---
title: 把中兴F50刷成OpenWrt，让零跑车机用上无线CarPlay
description: 把中兴F50刷成OpenWrt，打开蓝牙、接上USB无线网卡并装好CarBridge，让零跑车机用上无线CarPlay
date: 2026-12-24
lang: zh
tags: [openwrt, carplay, carlink, zte-f50]
---
零跑的车机不支持CarPlay，只内置了Carlink手机互联，而且只认安卓手机。作为iPhone用户，这件事一直让我耿耿于怀。

于是我干脆自己写了[CarBridge](https://github.com/karllee830/CarBridge)：在车里放一台跑OpenWrt的路由器，让它一头装作CarPlay车机接住iPhone的画面和声音，另一头装作安卓手机，通过Carlink投到车机上。两头都是无线的，画面和触摸回传自然没问题，歌名、歌手、专辑封面和车机的播放控制按键也都打通了，上车后iPhone就能自己连上。

硬件我挑的是中兴F50（型号MU300）。这是一台随身5G路由器，体积小、USB直接供电，里面的紫光展锐T760跑OpenWrt和CarBridge绰绰有余。下面记一下把F50从原厂系统刷成OpenWrt，再到接通蓝牙、外接网卡、最后在零跑车机上跑起无线CarPlay的全过程。

![零跑车机上显示的CarPlay](./carplay.jpg "CarPlay可以全屏，也能像这样放进车机窗口里，底部的媒体卡片会同步歌名和封面")

## 需要准备的东西

最后装在车上就长这样：F50底下插一个Type-C一分二转接头，一头插USB无线网卡，另一头接车里的USB供电。

![车里的F50、转接头和无线网卡](./hardware.jpg "装车后的样子：中兴F50、一分二转接头和USB无线网卡")

除了F50本体，额外买的配件加起来一百块出头：

- **USB无线网卡**：我用的是绿联AC650免驱双频网卡，芯片是RTL8811CU，用RTL8821CU的网卡也一样。F50自带的Wi-Fi要留着给iPhone开5GHz热点跑CarPlay，连车机的Carlink网络就得靠这第二块网卡。
- **Type-C一分二转接头**：C公转USB-A母带PD供电口，我买的是海备思的。F50没有电池，机身又只有一个Type-C口，得靠它一边接网卡一边从车里取电。
- **一张TF卡**：32GB就够用来装OpenWrt。装在卡上可以完全不动F50内部的安卓分区，对32GB版F50尤其省心。

除了这些配件，还需要一台已经root、能启动修改版boot镜像的F50——怎么root网上现成教程很多，动手前注意这步有变砖风险。电脑上要装好`adb`，macOS和Linux另需Python 3、`lz4`和`curl`，Windows用PowerShell就行。最后就是你自己的MFi私钥`identity.pk8`和证书`certificate.p7b`，CarPlay配件认证绕不开这俩文件，CarBridge里也没法附带。

## 刷入OpenWrt

F50上的OpenWrt来自开源项目[mu300-linux](https://github.com/dikeckaan/mu300-linux)。它不会破坏原厂安卓，平时随时可以切回去；万一Linux连续几次没起来，F50也会自己退回安卓。

不过安装时还是会改写`boot_b`（或`boot_a`）和`misc`这两个分区，真翻车了就得靠展锐线刷救砖，动手前建议先把项目的[使用前说明](https://github.com/dikeckaan/mu300-linux#before-you-start)看一遍。

先用USB线把F50连上电脑，打开USB调试，把仓库拉下来：

```bash
git clone https://github.com/dikeckaan/mu300-linux.git
cd mu300-linux
```

### 第零步：先备份基带分区

```bash
tools/backup-device.sh
```

这步会把F50独有的基带校准、IMEI这些分区备份到电脑里。虽然安装脚本不会动它们，可这几个分区一旦丢了，网上没有任何公开固件能补回来，基带就直接废了。备份里带着设备的IMEI，自己离线收好，别顺手传到公开仓库去。

顺便提一句，F50插着电脑通电的前几秒会等刷机工具发指令，收到就进下载模式。我自己动手前先拿展锐的`spd_dump`实测进过一次，只读了一遍分区表就正常重启回安卓，确认这条救砖退路是通的。只要启动链没坏，有这份备份在，总能把它写回原样。

### 第一步：看看机身空间

```bash
./install.sh --check
```

这步只读不写，主要看机身容量和安卓分区后面还剩多少空闲空间。64GB版一般能多出32GiB左右；如果报出来一点空闲都没有，那你手上的就是32GB版，我这台就是。安装脚本虽然也给了缩小`userdata`腾空间的选项，但会清空安卓里的全部数据，而且还是实验性的，不如直接装TF卡上踏实。

另外，如果TF卡以前在别的设备上装过Linux系统，先在电脑上清空一下，安装脚本不会主动覆盖已有Linux分区的卡。

### 第二步：装上OpenWrt

```bash
./install.sh
```

脚本自带中文，开头选中文就行。装之前记得**关机插好TF卡**，开机后再插得重启才能认出来。后面按提示一路选过去：

- **安装位置**选SD卡。卡会被格式化，机身内部只会动到`boot_b`（或`boot_a`）和`misc`这两个很小的分区。
- **系统**选OpenWrt。脚本会问要原版还是带MU300控制面板（看信号、收发短信、锁频段）的版本，按自己需要选就行，我选的是原版。
- **内核**一定要选**6.18**主线内核。只有主线内核支持把USB-C口切成主机模式，较新的6.18也已经自带RTL8811CU/RTL8821CU的`rtw88`驱动。如果以前装过5.4或老版本6.18，进OpenWrt后分别跑一下`mu300-update kernel 6.18`或`mu300-update apply`升上来就行。
- **默认启动Linux**选“是”。放车里不可能老接电脑，插卡直接进OpenWrt省事得多；拔掉卡或者连续5次启动失败，都会自动退回安卓。
- 最后设好root密码。

选完后，脚本会下载镜像、从F50里提取Wi-Fi和基带固件，再列一张即将写入的清单。核对完输入`INSTALL`就开始写了，写完会自动重启进OpenWrt。如果原厂安卓做过OTA升级，两个槽位的启动链可能对不上，脚本会自动把安卓槽位的启动链同步过去并校验——不然进了OpenWrt大概290秒，电源管理看门狗就会把机器直接断电。这步全自动完成，清单里也会写出来。

### 第三步：登进系统

等一分钟左右，电脑走USB网络就能直接连上：

```bash
ssh root@192.168.77.1
```

浏览器开`http://192.168.77.1`也能进LuCI，F50广播的Wi-Fi名称和密码沿用的都是原厂安卓那一套。以后哪天想回安卓，在OpenWrt里执行`mu300-next-boot android`再重启就行。

## 配好蓝牙、USB主机和外接网卡

趁F50现在还用USB连着电脑，把这一节的底层配置和下一节的CarBridge一口气全装完，最后再关机换转接头。这样不用中途切来切去换Wi-Fi，传文件也最顺手。

下面要靠`apk`装软件，先让F50连上外网——插张SIM卡走5G，或者在LuCI里临时连一下家里的Wi-Fi都行。

mu300-linux的OpenWrt镜像默认不会拉起蓝牙，也没把USB-C切到主机模式；再加上实际折腾时我还踩到了两个驱动和硬件的坑，干脆把F50跑CarBridge需要的四项配置打包成了一个脚本[f50-openwrt-extras](https://github.com/karllee830/f50-openwrt-extras)，装完都会做成系统服务开机自启。在电脑上拉下来拷进F50，一条命令全装上：

```bash
curl -fLO https://raw.githubusercontent.com/karllee830/f50-openwrt-extras/main/f50-extras.sh
scp -O f50-extras.sh root@192.168.77.1:/tmp/
ssh root@192.168.77.1 sh /tmp/f50-extras.sh install
```

默认会把四项都装上，也可以在`install`后面只挑自己要的名字。这四项各自解决一个问题：

- `bluetooth`负责把蓝牙拉起来：缺`bluez-daemon`和`dbus`会自动补装，然后按顺序加载`sprdbt_tty`驱动、用`mu300-bt-init`写入参数，再用`btattach`把控制器挂成`hci0`。
- `le-resolution`是我测试时踩出来的一个坑。主线内核会让F50这颗SC2355蓝牙芯片自己解析“私有地址”，结果它开启解析后会把用私有地址广播的车机报成`00:00:00:00:00:00`，搞得CarBridge明明扫得到车机，却总在40秒后连接超时。我在安卓平板上跑车机端测试时撞上了这个问题，零跑C10原车车机用的是固定地址，倒没中招。这个服务会在内核打开控制器解析时把它关掉，改由内核自己处理；启动前会先检测一下，以后上游修好了它就什么都不做，留着没副作用。
- `usb-host`用来把USB-C口从默认的设备模式切到主机模式，接上带供电口的一分二转接头就能带动USB网卡。它从**下次开机**才生效，所以现在电脑连着的USB SSH不会断。
- `wifi-awake`用来绕开主线`rtw88`驱动的网卡卡死问题。网卡空闲时驱动会给它断电，等下次扫描再重新上电加载固件，而RTL8811CU/RTL8821CU时不时就会在重新上电时彻底失联，日志里刷满`status: -71`，CarBridge再也连不上车机Wi-Fi，只能拔下来重插。在驱动修好前，我让服务给网卡挂了一个不收包的监听接口，插着的时候一直保持上电。

装完跑一下状态检查：

```bash
ssh root@192.168.77.1 sh /tmp/f50-extras.sh status
```

四个服务都显示已安装并启用，`hci0`那行看到`UP RUNNING`，蓝牙就算起来了；下面几行也会顺带显示当前内核需不需要`le-resolution`。

接着补上USB网卡的固件和模式切换工具，再让驱动开机自动加载。RTL8811CU和RTL8821CU在主线内核里共用`rtw88_8821cu`驱动，固件在`rtl8821ce-firmware`包里；至于`usb-modeswitch`，是因为绿联AC650这类“免驱”网卡刚插上时常会把自己伪装成存Windows驱动的虚拟光驱，装上它系统才会自动把它切回无线网卡：

```bash
ssh root@192.168.77.1 'apk update && apk add rtl8821ce-firmware usb-modeswitch && echo rtw88_8821cu > /etc/modules.d/60-rtw88'
```

## 安装CarBridge，换转接头开机

继续保持F50联网，安装时`apk`会自动补齐`iw`、`wpad-basic-mbedtls`这些依赖。去CarBridge在Github上的[Releases](https://github.com/karllee830/CarBridge/releases)下载最新版的三个包：

- `carbridge-<版本>-r1-aarch64_generic-<OpenWrt版本>.apk`：主程序，F50选`aarch64_generic`架构，比如`carbridge-0.2.0-r1-aarch64_generic-25.12.6.apk`；
- `luci-app-carbridge-<版本>-r1.apk`：LuCI网页界面；
- `luci-i18n-carbridge-zh-cn-<版本>.apk`：网页中文翻译。

拷到F50上装好。Release里的包没做签名，必须带上`--allow-untrusted`：

```bash
scp -O carbridge-*.apk luci-*.apk root@192.168.77.1:/tmp/
ssh root@192.168.77.1 'apk add --allow-untrusted /tmp/carbridge-*.apk /tmp/luci-app-carbridge-*.apk /tmp/luci-i18n-carbridge-zh-cn-*.apk'
```

如果前面为了联网，在LuCI里给F50内置Wi-Fi建过连家里路由器的无线客户端，装完记得删掉或停用——不然拿到车上离开家里Wi-Fi范围后，可能会拖着F50自带的热点起不来。

到这里，需要用USB直连电脑跑的命令就全部结束了。把F50关机：

```bash
ssh root@192.168.77.1 poweroff
```

拔掉连电脑的线，把F50插上Type-C一分二转接头，接好USB无线网卡和电源再开机。

从这次启动起，USB-C口进入主机模式，电脑没法再通过USB连F50的网络或串口了。以后连上F50自己的Wi-Fi热点，照样用`192.168.77.1`访问就行。哪天要是真想临时切回USB设备模式，连着热点SSH跑一句`/etc/init.d/f50-usb-host stop`就行，想彻底撤掉就用`sh f50-extras.sh remove usb-host`；拔掉TF卡切回安卓的退路也一直都在。

开机等一分钟连上F50热点，可以顺手跑一下`ssh root@192.168.77.1 iw dev`，确认除了内置的`wlan0`，外接的USB无线网卡也已经认出来了——装了`wifi-awake`的话，旁边还会多一个`wlawake`开头的监听接口。

## 在网页里配对

手机或电脑连上F50的热点，打开`http://192.168.77.1`进LuCI，点进**服务 → CarBridge**。后面所有配置我都做进网页里了，不用再手改配置文件，按顺序走完四步就行：

1. **选连车机的网卡**：在下方**设置**里把**连接车机的 Wi-Fi 网卡**选成刚插上的USB网卡，保存并应用。CarBridge会按MAC地址记住这块网卡，自动把它从OpenWrt自己的无线配置里摘出来并命名成`carlink0`，以后重启或重新插拔都不用管。如果选项旁边提示路由器自己的Wi-Fi正在用它，直接选并保存即可；万一无线重载顺手清掉了`wifi-awake`的监听接口，重启一次F50或跑一下`/etc/init.d/f50-wifi-awake restart`就能补回来。
2. **传MFi证书**：点CarPlay卡片上的**MFi 证书**，上传自己的`identity.pk8`和`certificate.p7b`。校验确认私钥和证书配套后，CarPlay就会自动起来。
3. **配对车机**：在车机上打开Carlink，屏幕上会出6位验证码。网页里点**车机列表**上方的**配对车机**，输进去再点**开始连接**，配完之前让车机停在验证码页面别切走。
4. **配对iPhone**：网页点**配对 iPhone**再点**开始配对 iPhone**，然后在iPhone的蓝牙设置里找到**CarBridge**点配对，等几秒在弹窗里允许CarPlay就行。

配完这一遍，以后只要车机和iPhone都在，CarBridge就会自己连上。平时上车把转接头插进车里USB口，等F50开机过一会儿，车机上就会自己弹出CarPlay。

## 装车用下来的几点经验

在车上实际用下来，有几个地方值得顺嘴提一下：

- **窗口模式要校准一次**：CarPlay除了全屏，也支持零跑车机的横屏和竖屏窗口，用屏幕上的窗口按钮就能随时切。第一次进窗口模式时，画面会让你轻点一下屏幕来测实际显示区域，测完CarBridge会按比例算出合适的DPI和尺寸，图标大小才看着顺眼。以后想重测，在对应车机的**高级设置**里点**重新校准**就行。
- **零跑C10别强开H.265**：单台车机的**高级设置**里能调帧率（默认跟着车机走，也能手动拉到60帧/秒）、编码和导航声音通道。编码建议老老实实保持默认或关掉走H.264，别切到**始终开启**——零跑C10本身不支持H.265投屏，硬开会直接黑屏，而且车里这么近的Wi-Fi速率远高于CarPlay码率，H.264清晰度已经够用了。要是觉得导航播报时压低音乐音量的逻辑不合习惯，可以把**导航声音通道**换成媒体、电话或AI助手试试。
- **中途手动断开怎么连回来**：车机只有在Carlink等着连手机时才会主动找CarBridge。如果中途手动断开了没自己连上，在车机上重新点一下Carlink里的重连就行。
- **真出问题看哪里的日志**：哪天要是碰到蓝牙连上了但Wi-Fi死活连不上车机，先`logread -e rtw88`看看有没有刷出`status: -71`，真卡死了把USB网卡拔下来重插就能恢复，装了`wifi-awake`后正常不会再碰到。其他问题可以直接拉到网页最下面看**日志**，或在F50上跑`logread -e carbridge`；要查声音、麦克风这类细节，点开底部的**显示高级设置**把**详细日志**打开，网页里就能直接下载。

其余的配置说明和排查细节我都写在CarBridge的[说明文档](https://github.com/karllee830/CarBridge/blob/main/docs/README.zh-CN.md)里了，这里就不再展开。
