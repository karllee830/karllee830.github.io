---
title: 不刷OpenWrt：为小米AX3600原厂固件解锁完整256MB闪存与双栈TPROXY内核模块
description: 保留小米AX3600原厂固件，通过外部内核模块解锁尾部143MB闲置闪存并补齐双栈TPROXY，顺带排查struct net_device ABI偏移与Linux 4.4 IPv6半连接Bug
date: 2026-12-24
lang: zh
tags: [xiaomi-ax3600, linux-kernel, qsdk, mtd, netfilter]
---
小米AX3600是高通IPQ8071A的老机型了，网上大多数人的玩法都是直接刷OpenWrt。不过我一直留着原厂固件（版本`1.1.25`）：平时用原厂网页后台和米家管理够省心；家里还有同品牌的子路由组Mesh，背后牵涉`cab_meshd`、`hyfi-bridging`以及802.11k/v漫游协同这些闭源守护进程，刷第三方固件很难完整保住；另外高通QSDK原厂固件里的NSS（Network Subsystem）硬件加速也最成熟。

但拿原厂系统当主力网关用久了，有两个限制一直挺难受：

1. **大半块闪存空着没用**：主板上焊的是256MB SPI-NAND，原厂分区表划到`0x070c0000`（约112.75MB）就停了，尾部整整143.25MB压根没建分区。与此同时，真正可读写的持久化分区`/data`只有20MB出头，稍微放点自定义服务、抓包工具或者持久化数据就满了；要是把大体积二进制解压到`/tmp`内存盘里跑，又白白吃掉几十MB内存。
2. **内核缺`TPROXY`和`socket`模块**：在Linux上跑内网透明四层/七层网关、流量审计或透明缓存时，`REDIRECT`靠NAT会改写目的地址，`TUN`则要把完整三层IP包拷进用户态再跑一套用户态协议栈；相比之下，Netfilter的`TPROXY`配合`IP_TRANSPARENT`透明套接字能直接在内核TCP/IP协议栈里终结流量，既保留原始目的地址，又省掉了用户态协议栈的CPU和内存开销。但原厂`4.4.60`内核没开`CONFIG_NETFILTER_XT_TARGET_TPROXY`和`CONFIG_NETFILTER_XT_MATCH_SOCKET`，用户态的`iptables 1.6.2`也少了对应的动态库。

既不想刷掉原厂系统，也不想动U-Boot和原厂`vmlinux`，最省事的办法就是顺着原厂内核的二进制ABI，把缺的闪存分区驱动和Netfilter功能编成独立的`.ko`模块和用户态插件动态挂进去。

动手之前以为只是常规交叉编译，结果在模块编出来后连续踩了两个硬坑：一个是高通QSDK子版本差异带来的结构体8字节偏移错位，另一个是Linux 4.4内核自己遗留的IPv6半连接Bug。下面按顺序记一下整个过程。

## 原厂内核环境与ABI基线

在开了SSH的AX3600上，再配合解包官方`1.1.25`固件里的UBI内核卷，先把目标环境确认清楚：

- **内核版本**：`Linux 4.4.60 SMP PREEMPT aarch64`，基于高通QSDK 11分支编译；
- **模块校验**：未开启`CONFIG_MODVERSIONS`符号CRC校验，也未开启`CONFIG_MODULE_SIG`模块签名检查，但开了`CONFIG_MODULE_STRIPPED=y`；
- **内核配置**：原厂固件里保留了完整的4309行`.config`；
- **用户态环境**：`musl` C库，`iptables v1.6.2`（对应`libxtables.so.12`）。

没有模块签名检查，意味着只要导出符号和数据结构布局对得上，自己编的`.ko`就能直接`insmod`。但没开`MODVERSIONS`也有副作用：加载时内核不会检查任何结构体的字段偏移。就算某个核心网络结构体在头文件里差了4个字节，`insmod`照样安静地成功，直到真实流量第一次触发指针解引用，路由器才会直接Kernel Panic重启。

## 不动分区表，用内核模块解锁143MB闪存

OpenWrt社区解锁AX3600完整256MB闪存的常规做法，是改写`0:MIBIB`硬件分区表或修改U-Boot启动参数。动底层分区表不仅有变砖风险（翻车就得拆机接TTL串口救砖），还会破坏原厂A/B双系统分区的固定布局。

其实Linux MTD子系统在内核态本来就导出了`mtd_add_partition()`和`mtd_del_partition()`。写一个很小的外部模块`ax3600_ext_mtd.ko`，加载时遍历现有NAND子分区，算出最后一个原厂分区的结束位置（`0x070c0000`），按128KiB擦除块对齐，再把直到256MB闪存末尾（`0x10000000`）的未分配空间动态注册成一个新的MTD分区就行：

```c
// ax3600_ext_mtd.c 核心分区注册逻辑节选
for (i = 0; i < 64; i++) {
	mtd = get_mtd_device(NULL, i);
	if (IS_ERR(mtd))
		continue;
	if (mtd_is_partition(mtd)) {
		struct mtd_info *m = mtdpart_get_master(mtd);
		if (m && (m->type == MTD_NANDFLASH || m->type == MTD_MLCNANDFLASH)) {
			if (!target_master)
				target_master = m;
			if (m == target_master) {
				uint64_t end = mtdpart_get_offset(mtd) + mtd->size;
				if (end > max_end)
					max_end = end;
			}
		}
	}
	put_mtd_device(mtd);
}

eb = target_master->erasesize;
start = div64_u64(max_end + eb - 1, eb) * eb;
len = target_master->size - start;

ret = mtd_add_partition(target_master, part_name, (long long)start, (long long)len);
```

为了防止误加载到128MB闪存的机型上，模块里顺手加了物理闪存总容量（`>= 256MiB`）和尾部剩余空间（`>= 16MiB`）两道校验。

在AX3600上`insmod ax3600_ext_mtd.ko`后，内核日志里直接出现新注册的`mtd19`：

```text
ax3600_ext_mtd: registered mtd19 'ext_data' [0x070c0000 - 0x10000000] (143 MiB)
```

第一次使用时，格式化成带`zlib`透明压缩的UBIFS挂到`/userdisk/ext`：

```bash
ubiformat /dev/mtd19 -y
ubiattach -p /dev/mtd19
ubimkvol /dev/ubi2 -N ext_data -m
mkdir -p /userdisk/ext
mount -t ubifs -o rw,noatime,compr=zlib /dev/ubi2_0 /userdisk/ext
```

实测尾部这1146个擦除块从出厂就没写过，0坏块，扣掉UBI磨损均衡开销后实际可用**121.5MB**。大体积程序现在可以直接放在`/userdisk/ext`上，由内核按需分页（Demand Paging）映射运行：`/data`分区的占用率从72%降到了8%左右，原本被`/tmp`（`tmpfs`）占掉的五十多MB内存也腾了出来，只读代码页在内存紧张时还能随时回收。要是不加载这个模块，原厂的19个分区和`0:MIBIB`分区表依然原封不动。

## 坑一：`struct net_device`差了8字节

接下来用原厂`.config`配合公开的`qsdk-11`内核树，把`xt_TPROXY.ko`、`xt_socket.ko`和对应的`iptables`动态库编好放上机器。模块都能顺利`insmod`，`iptables -j TPROXY`规则也成功写进内核。

但只要规则里没显式写`--on-ip`（即默认监听`0.0.0.0`或`::`），第一批测试流量刚命中`mangle PREROUTING`，路由器就立刻卡死，紧接着被硬件看门狗拉重启。

手头没接串口看Panic栈，最直接的查法就是静态反汇编对账：把原厂`1.1.25`解包出来的`vmlinux`和自己编出的`xt_TPROXY.ko`放一起，对照路由器`/proc/kallsyms`里的内核符号地址，逐条指令核对结构体偏移。

核了一圈：`sizeof(struct module)`都是`0x280`（640字节），`sk_buff`（`sk = #24`、`dev = #32`、`mark = #172`）、`sock`与`inet_sock`（`sk_socket = #528`、`sk_mark = #576`、`transparent = #680`）以及`xt_action_param`全对得上。一直查到`tproxy_tg4`和`tproxy_tg6_v1`读入站网卡地址的地方，才抓到错位：

| `struct net_device` 字段 | 原厂 `1.1.25` `vmlinux` 实测偏移 | 初始编译 `xt_TPROXY.ko` 偏移 |
| :--- | :---: | :---: |
| `dev->flags` / `dev->priv_flags` | `#544` / `#548` | `#544` / `#548` |
| `dev->gflags` / `dev->mtu` | `#552` / `#560` | `#556` / `#564` |
| **`dev->ip_ptr`（IPv4配置指针）** | **`#760` (`0x2f8`)** | **`#768` (`0x300`)** |
| **`dev->ip6_ptr`（IPv6配置指针）** | **`#776` (`0x308`)** | **`#784` (`0x310`)** |

原因很明确：公开的`qsdk-11`仓库比小米编`1.1.25`时用的分支略新，高通在`include/linux/netdevice.h`的`priv_flags`后面多加了一个4字节字段`unsigned int priv_flags_ext;`。在64位架构下，受后面8字节对齐成员（`struct netdev_hw_addr_list uc`）影响，这4个字节把后面的字段整体往后挤了8字节。

当`TPROXY`规则没指定固定IP时，`tproxy_laddr4()`和`tproxy_laddr6()`会解引用`skb->dev->ip_ptr`和`skb->dev->ip6_ptr`去拿网卡主IP；偏移错开8字节后，实际读到的是旁边的`dn_ptr`和`ax25_ptr`，一解引用就当场崩掉。我又往深处多核了一层`in_device`、`in_ifaddr`、`inet6_dev`和`inet6_ifaddr`的内部偏移，确认往下的结构体全是一致的。

修起来倒简单：编译前把`include/linux/netdevice.h`里多出的`priv_flags_ext`删掉，再写个校验脚本在编完后直接解析`xt_TPROXY.ko`的`.text`段AArch64机器码，确认里面存在`#760`和`#776`的偏移加载指令、且不含`#768`和`#784`。重新编完换上去，死机就彻底消失了。

## 坑二：Linux 4.4.60的IPv6半连接丢包Bug

死机修掉后，IPv4透明转发跑通了。但切到双栈客户端测IPv6时，又冒出一个很隐蔽的现象：

- 客户端发起IPv6 TCP连接，`connect()`在5毫秒内返回成功——说明`SYN`和`SYN-ACK`都过了（双栈客户端的Happy Eyeballs因此以为IPv6正常，不会回退到IPv4）；
- 紧接着发应用层数据，连接卡死直到超时；
- 路由器上跑`netstat -antp`，这条客户端眼里已经`ESTABLISHED`的IPv6连接，在路由器内核里居然还停在`SYN_RECV`；
- 对比发包前后的`ip6tables -v -n -x`计数：`mangle PREROUTING`的`TPROXY`规则命中了9个包（1个`SYN` + 1个`ACK` + 7次重传），但后面的`filter INPUT`只收到了最初那1个`SYN`，剩下8个包全被`xt_TPROXY.ko`直接`NF_DROP`了。更奇怪的是，偶尔又有零星几条IPv6连接能正常建链跑完数据。

顺着`xt_TPROXY.c`里的`tproxy_sk_is_transparent()`去翻`4.4.60`内核源码，再反汇编原厂`vmlinux`核实，发现这是Linux 4.4内核自己的一处遗留Bug：

1. 第三次握手的`ACK`到达`tproxy_tg6_v1`时，内核Socket查找返回的是处于`TCP_NEW_SYN_RECV`（状态码`12`）的半连接对象`struct request_sock`；
2. `tproxy_sk_is_transparent()`对`TCP_NEW_SYN_RECV`状态，靠读取`inet_rsk(req)->no_srccheck`位域（偏移`#233`字节的第5位）来判断它是不是归属透明监听套接字；
3. IPv4路径`tcp_v4_init_req()`（`net/ipv4/tcp_ipv4.c`）在收到`SYN`初始化半连接时写了：
   `inet_rsk(req)->no_srccheck = inet_sk(sk)->transparent;`
4. 但Linux 4.4.60的IPv6路径`tcp_v6_init_req()`（`net/ipv6/tcp_ipv6.c`）漏了这一行。反汇编原厂`vmlinux`里的`tcp_v6_init_req`能清楚看到，偏移`#233`字节只写入了`tstamp_ok`、`sack_ok`和`wscale_ok`三个位，第5位`no_srccheck`压根没初始化。

这下“偶尔有几条IPv6能连上”也就说得通了：内核在`reqsk_alloc()`里分配半连接对象用的是不自动清零的`kmem_cache_alloc()`，不是`kzalloc()`。如果一条IPv6半连接正好复用了刚被IPv4透明连接释放回Slab的内存块，残留的第5位碰巧是`1`，第三次握手就能混过去；要是拿到干净的内存块（第5位为`0`），`tproxy_sk_is_transparent()`就会把它当成非透明连接，把`ACK`和后面的重传包全丢掉。

不改原厂`vmlinux`，也能在外部模块里绕过去。翻`include/net/request_sock.h`里的`reqsk_alloc()`，内核创建半连接时一定会把父监听套接字指针存进`req->rsk_listener`（偏移`#96`）。所以在`xt_TPROXY.c`和`xt_socket.c`的`TCP_NEW_SYN_RECV`分支里，直接顺着父监听套接字去查`transparent`标志即可：

```c
case TCP_NEW_SYN_RECV:
	if (inet_reqsk(sk)->rsk_listener) {
		if (inet_sk(inet_reqsk(sk)->rsk_listener)->transparent)
			return true;
	} else if (inet_rsk(inet_reqsk(sk))->no_srccheck) {
		return true;
	}
	break;
```

父监听套接字由`sk_prot_alloc()`清零分配，它的`transparent`标志（偏移`#680`）一定是初始化过的。这段逻辑编成AArch64汇编只有4条指令，既修掉了4.4.60上IPv6 `TPROXY`半连接丢包，也去掉了未初始化Slab内存的随机性。热替换模块后，`SYN_RECV`残留连接清零，IPv4和IPv6双栈建链都恢复正常。

## 跑起来之后

整套改完，U-Boot、`vmlinux`和`0:MIBIB`分区表全都没动，小米原厂后台、米家、子路由Mesh漫游和高通NSS硬件加速照旧可用。现在`/tmp`占用压在2%左右（不到5MB），连续跑了几十GB双栈流量，四核CPU负载基本在`0.01 ~ 0.08`之间，可用内存保持在70MB以上，`dmesg`也没有异常报错。

对AX3600这种底子不错、又舍不得原厂无线和Mesh的机器来说，不换固件、只靠外部内核模块把缺的功能补齐，折腾起来还挺有意思的。
