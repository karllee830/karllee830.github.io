---
title: 把中兴F50刷成OpenWrt，让零跑车机用上无线CarPlay
description: 中兴F50从原厂系统换成OpenWrt，再装上CarBridge
date: 2026-11-20
lang: zh
tags: [openwrt, carplay, carlink, zte-f50]
draft: true
---
零跑的车机不支持CarPlay，只有一个叫Carlink的手机互联，而且只认安卓手机。作为iPhone用户，这件事一直让我耿耿于怀。

于是我写了[CarBridge](https://github.com/karllee830/CarBridge)：在车里放一台OpenWrt路由器，让它装作一台CarPlay汽车接收iPhone的画面，再装作一台安卓手机，用Carlink投到车机上。两头都是无线的，iPhone上车就能自动连上。

路由器我选的是中兴F50。这是一台随身5G路由器，体积小，USB供电，芯片是紫光展锐T760，跑OpenWrt绰绰有余。本文记录F50从原厂系统换成OpenWrt，再装上CarBridge的全过程。

![零跑车机上显示的CarPlay](./carplay.jpg "最终效果：CarPlay投在零跑车机上，可以全屏，也可以像这样放在车机的窗口里")

## 准备工作

最终装在车上的样子如下，F50下面插着一个一分二的转接头，一头是无线网卡，另一头接车里的USB供电：

![车里的F50、转接头和无线网卡](./hardware.jpg)

除了F50，配件加起来一百元出头：

- **一块USB无线网卡**：我用的是绿联的AC650免驱双频网卡，芯片为RTL8811CU，RTL8821CU的网卡也可以。F50自己的Wi-Fi用来给iPhone开热点，连车机需要第二块网卡。
- **一个Type-C一分二转接头**：C公转A母，并且带PD供电口，我用的是海备思的。F50没有电池，也不支持USB PD，转接头要把车里的电同时供给F50和网卡。
- **一张TF卡**：32GB足够，用来装OpenWrt，这样F50内部的存储一点都不用动。

另外还需要：

- **一台中兴F50**，已经root，并且能启动修改过的boot镜像。如何root不在本文的范围内，网上有不少教程，但请注意这一步有变砖的风险。
- **一台装有`adb`的电脑**。macOS和Linux还需要Python 3、`lz4`和`curl`，一般系统里都有。Windows则用PowerShell即可。
- **你自己的MFi身份**，即`identity.pk8`与`certificate.p7b`两个文件。这是配件使用CarPlay所必需的，CarBridge并不附带。

## 刷入OpenWrt

F50上的Linux来自开源项目[mu300-linux](https://github.com/dikeckaan/mu300-linux)（MU300是F50的型号）。它把Linux装进内部存储的空闲空间，不会动安卓的分区，安卓也会一直保留，随时可以切回去。如果Linux连续几次启动失败，F50会自己回到安卓。

不过它会改写`boot_b`（或`boot_a`）和`misc`两个分区，出了问题可能需要用展锐的线刷工具救砖。请务必先读一遍项目的[说明](https://github.com/dikeckaan/mu300-linux#before-you-start)。

将F50用USB连上电脑，打开USB调试，然后下载项目：

```bash
git clone https://github.com/dikeckaan/mu300-linux.git
cd mu300-linux
```

### 第零步：备份

```bash
tools/backup-device.sh
```

这一步会把F50自己独有的数据（基带校准、IMEI等分区）备份到电脑上。安装过程不会碰这些分区，但它们一旦丢失，没有任何固件能恢复，基带就彻底坏了。备份里有你的IMEI，请妥善保管，不要传到任何仓库里。

顺带一提，F50的启动程序在接上电脑开机的那几秒里，会等待刷机工具发来的指令，收到后就进入下载模式。我在动手前用展锐的`spd_dump`实际进过一次下载模式，只读了分区表就正常重启回安卓，确认了这条救砖的退路是通的。只要启动链本身没坏，靠这份备份就能把F50写回原样。

### 第一步：检查设备

```bash
./install.sh --check
```

这一步只读不写，会报告存储大小和安卓分区之后的空闲空间。64GB版本的F50一般有32GiB左右的空闲空间。如果报告没有任何空闲空间，说明你手上的是32GB版本，我的这台就是。这时安装程序可以缩小`userdata`腾出空间，但这会清空安卓的全部数据，并且仍是实验性功能。装在TF卡上就没有这个问题，这也是我推荐用TF卡的原因。

注意，安装程序不会格式化一张装着其他Linux系统的卡。如果TF卡以前在别的设备上用过，请先在电脑上把它清空。

### 第二步：安装

```bash
./install.sh
```

安装程序支持中文，开始时选择即可。接下来它会依次询问：

- **装在哪里**：选SD卡。卡会被格式化，内部存储上只会写入`boot_b`（或`boot_a`）与`misc`两个分区的一小部分。请在关机状态下插卡，开机后插入的卡要重启才能读到。
- **装什么系统**：选OpenWrt。它还会问用哪种OpenWrt，原版的，或是带MU300控制面板的（能看信号、收发短信、锁频段），我用的是原版。
- **用哪个内核**：选**6.18**，也就是主线内核。后面要把USB-C口切成主机，只有主线内核才行；网卡的驱动也已经在内核里了。如果已经装成了5.4，在OpenWrt里执行`mu300-update kernel 6.18`再重启即可。
- **是否默认启动Linux**：选是。这样只要插着TF卡，F50开机就会进OpenWrt；拔掉卡，或者OpenWrt连续5次启动失败，它会自己回到安卓。F50放在车上不方便接电脑，默认启动OpenWrt省事很多。
- **root密码**。

它会下载现成的镜像，从你的F50上拷贝Wi-Fi和基带的文件，列出即将写入的内容，等你输入`INSTALL`后开始写入，完成后重启进入OpenWrt。

如果安卓经过OTA升级，两个槽位的启动链可能不一样，安装程序会先把安卓所在槽位的启动链复制到Linux的槽位，再读回校验。否则OpenWrt跑起来大约290秒后，F50会被电源管理的看门狗直接断电。这一步是自动的，安装前列出的清单里会写明。

### 第三步：登录

等一分钟左右，在电脑上：

```bash
ssh root@192.168.77.1
```

或者直接在浏览器打开`http://192.168.77.1`进入LuCI。F50广播的Wi-Fi热点沿用了安卓里的名称和密码。

之后想回安卓，在OpenWrt里执行`mu300-next-boot android`再重启即可。

## 打开蓝牙

mu300-linux的OpenWrt镜像开机时不会启动F50的蓝牙，也没有装BlueZ。F50的蓝牙要先加载`sprdbt_tty`驱动，用`mu300-bt-init`写入配置参数，再由`btattach`挂成`hci0`。我把这些步骤，连同下一节的USB主机模式，写成了一个脚本[f50-openwrt-extras](https://github.com/karllee830/f50-openwrt-extras)，装好后每次开机都会自动运行。

脚本要用`apk`装几个软件包，所以先让F50联网：插上SIM卡用5G，或者在LuCI里连一个Wi-Fi都可以。

在电脑上下载脚本，拷到F50上：

```bash
curl -fLO https://raw.githubusercontent.com/karllee830/f50-openwrt-extras/main/f50-extras.sh
scp -O f50-extras.sh root@192.168.77.1:/tmp/
```

然后装上蓝牙：

```bash
ssh root@192.168.77.1 sh /tmp/f50-extras.sh install bluetooth le-resolution
```

- **bluetooth**：缺BlueZ和D-Bus时先装上，然后马上把控制器挂成`hci0`，以后每次开机也会自动挂上。
- **le-resolution**：修复一个蓝牙LE连接的问题。主线内核会让F50的蓝牙控制器自己解析“私有地址”，可这颗控制器解析后，会把用私有地址广播的车机报告成`00:00:00:00:00:00`，F50就永远连不上它：CarBridge能扫到车机，却每次连接都在40秒后失败。我在用安卓平板上的车机应用调试时碰上了这个问题；我那台零跑C10的原车车机用的是固定地址，没有碰到。这个脚本会在内核打开解析时把它关掉，改由内核自己解析。它会先检查内核，如果内核已经修好了这个问题，它就什么都不做，所以一直装着也没关系。

装好后可以检查一下：

```bash
ssh root@192.168.77.1 sh /tmp/f50-extras.sh status
```

`hci0`那一行显示`UP RUNNING`，就说明蓝牙起来了。最后一行会告诉你现在的内核需不需要le-resolution。

## 接上无线网卡

F50的USB-C口默认是“设备”，被电脑或充电头供电时不会变成主机。插着带PD供电口的转接头时，这个口其实可以当主机用，只是要在开机时把它切过去。同一个脚本也能做这件事：

```bash
ssh root@192.168.77.1 sh /tmp/f50-extras.sh install usb-host
```

再装上网卡的固件，并让驱动开机自动加载。RTL8811CU和RTL8821CU的网卡在主线内核里用的都是`rtw88_8821cu`驱动：

```bash
ssh root@192.168.77.1 'apk add rtl8821ce-firmware usb-modeswitch && echo rtw88_8821cu > /etc/modules.d/60-rtw88'
```

然后关机，把F50插到转接头上，接上网卡和供电，再开机。从这次开机起，USB-C口就是主机了，`ssh root@192.168.77.1 iw dev`能看到网卡。

网卡的接口需要命名为`carlink0`。它不能出现在`/etc/config/wireless`里，CarBridge会自己用它去连车机的网络。

目前主线内核里的这个网卡驱动有时会卡死：网卡空闲时驱动会给它断电，下次扫描或连接前再重新上电，网卡可能就在重新上电时不再响应。这时日志里会刷出大量`status: -71`，CarBridge一直连不上车机的Wi-Fi。在驱动修好之前，可以用同一个脚本让网卡一直保持上电：

```bash
ssh root@192.168.77.1 sh /tmp/f50-extras.sh install wifi-awake
```

如果网卡已经卡住了，把它拔下来重新插上就好。

接好之后，F50的USB-C口就被转接头占用了，电脑不能再通过USB连F50。之后连上F50的热点，同样访问`192.168.77.1`即可。

## 安装CarBridge

安装时同样要从OpenWrt的软件源下载依赖，F50要保持联网。

到CarBridge的[Releases](https://github.com/karllee830/CarBridge/releases)页面下载三个文件：

- `carbridge-<版本>-r1-aarch64_generic-25.12.6.apk`，F50对应的是`aarch64_generic`；
- `luci-app-carbridge-<版本>-r1.apk`，网页管理界面；
- `luci-i18n-carbridge-zh-cn-<版本>.apk`，管理界面的中文翻译。

拷到F50上安装：

```bash
scp -O carbridge-*.apk luci-*.apk root@192.168.77.1:/tmp/
ssh root@192.168.77.1
cd /tmp
apk add --allow-untrusted ./carbridge-*.apk ./luci-app-carbridge-*.apk ./luci-i18n-carbridge-zh-cn-*.apk
```

安装包没有签名，所以需要`--allow-untrusted`。

## 配对车机与iPhone

打开`http://192.168.77.1`，进入**服务 → CarBridge**。

1. **上传MFi证书**：点CarPlay卡片上的**MFi 证书**按钮，上传`identity.pk8`和`certificate.p7b`。CarBridge会检查两者是否配套，安装后CarPlay立即启动。
2. **配对车机**：在车机上打开Carlink，屏幕上会显示6位验证码。在网页上点**配对车机**，输入验证码，再点“开始连接”。配对完成前，请让车机停在显示验证码的界面。
3. **配对iPhone**：点**配对 iPhone**，然后在iPhone的**设置 → 蓝牙**中，轻点“其他设备”下的**CarBridge**进行配对，再允许使用CarPlay。

之后只要车机和iPhone都在，CarBridge就会自己连上。上车时把转接头的PD口接上车里的USB供电，F50开机后过一会儿，车机上就会出现CarPlay。

如果车机断开后没有再连上，在车机上打开Carlink，或者点一下它的重新连接按钮即可。车机只有在Carlink等待手机时才会去找CarBridge。

更多设置和常见问题，可以参考CarBridge的[说明文档](https://github.com/karllee830/CarBridge/blob/main/docs/README.zh-CN.md)。
