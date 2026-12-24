---
title: 把中兴F50刷成OpenWrt，让零跑车机用上无线CarPlay
description: 中兴F50从原厂系统刷成OpenWrt，配置蓝牙、USB无线网卡并部署CarBridge的完整实操教程
date: 2026-12-24
lang: zh
tags: [openwrt, carplay, carlink, zte-f50]
---
零跑的车机不支持CarPlay，只内置了Carlink手机互联功能，而且仅支持安卓手机。作为iPhone用户，这件事一直让我耿耿于怀。

于是我写了[CarBridge](https://github.com/karllee830/CarBridge)：在车里放一台运行OpenWrt的路由器，让它一头装作CarPlay车机接收iPhone的画面和声音，另一头装作安卓手机通过Carlink投屏到车机上。两头都是无线的，不仅能投画面和回传触摸，歌名、歌手和专辑封面也能一并同步到车机，车机上的播放控制按键也能正常切歌、暂停，上车后iPhone就会自动连上。

路由器我选的是中兴F50（型号MU300）。这是一台随身5G路由器，体积小、USB供电，芯片是紫光展锐T760，跑OpenWrt和CarBridge绰绰有余。下面记录F50从原厂系统刷成OpenWrt，再到配置蓝牙、USB无线网卡并跑通无线CarPlay的完整实操过程。

![零跑车机上显示的CarPlay](./carplay.jpg "最终效果：CarPlay可以全屏，也可以像这样放在车机的窗口里，底部的车机媒体卡片也会同步显示歌名与专辑封面")

## 准备工作

装在车上的最终形态如下：F50底部接一个Type-C一分二转接头，一侧插USB无线网卡，另一侧接车里的USB供电。

![车里的F50、转接头和无线网卡](./hardware.jpg "装车形态：中兴F50、一分二转接头与USB无线网卡")

除了F50本体，额外配件加起来一百元出头：

- **一块USB无线网卡**：我用的是绿联AC650免驱双频网卡，芯片为RTL8811CU，RTL8821CU芯片的网卡同样适用。F50内置的Wi-Fi要用来给iPhone开CarPlay热点（建议5GHz），连车机的Carlink网络需要第二块无线网卡。
- **一个Type-C一分二转接头**：C公转USB-A母且带PD供电口，我用的是海备思的。F50没有电池，机身也只有一个Type-C口，需要靠转接头同时给F50和无线网卡供电。
- **一张TF卡**：32GB就足够，用来安装OpenWrt。装在卡上可以完全不动F50内部的安卓分区，对32GB版本的F50尤其省心。

另外还需要准备：

- **一台已root的中兴F50**：需支持启动修改过的boot镜像。如何获取root不在本文范围内，网上有不少现成教程，但请注意这一步存在变砖风险。
- **一台装有`adb`的电脑**：macOS和Linux另需Python 3、`lz4`和`curl`（其中部分工具系统通常自带，缺哪个补装即可）；Windows用PowerShell即可。
- **你自己的MFi身份文件**：即私钥`identity.pk8`与证书`certificate.p7b`。这是CarPlay配件认证所必需的，CarBridge并不附带。

## 刷入OpenWrt

F50上的OpenWrt来自开源项目[mu300-linux](https://github.com/dikeckaan/mu300-linux)。它不会破坏原厂安卓系统，安卓会一直保留，随时可以切回去；如果Linux连续几次启动失败，F50也会自动退回安卓。

不过安装过程会改写`boot_b`（或`boot_a`）和`misc`两个分区，万一出错可能需要用展锐的线刷工具救砖。动手前请务必先读一遍项目的[使用前说明](https://github.com/dikeckaan/mu300-linux#before-you-start)。

用USB线将F50连上电脑，开启USB调试，然后把项目拉到本地：

```bash
git clone https://github.com/dikeckaan/mu300-linux.git
cd mu300-linux
```

### 第零步：备份基带与设备分区

```bash
tools/backup-device.sh
```

这一步会把F50独有的基带校准、IMEI等分区备份到电脑上。安装脚本不会碰这些分区，但它们一旦丢失，没有任何公开固件能补回，基带会彻底报废。备份中包含设备的IMEI，请离线妥善保管，切勿上传到任何公开仓库。

顺带一提，F50连着电脑通电后的最初几秒会等待刷机工具发来指令，收到后便进入下载模式。我在动手前用展锐的`spd_dump`实际进过一次下载模式，只读了一遍分区表就正常重启回安卓，确认了这条救砖退路是通的。只要启动链本身没坏，靠这份备份就能把F50写回原样。

### 第一步：检查存储空间

```bash
./install.sh --check
```

这一步只读不写，会报告机身存储容量以及安卓分区之后的空闲空间。64GB版本的F50一般还有32GiB左右的空闲空间；如果报告没有任何空闲空间，说明你手上的是32GB版本，我这台就是。此时安装程序虽提供了缩小`userdata`腾出空间的选项，但这会清空安卓的全部数据，而且仍属实验性功能。装在TF卡上没有这些顾虑，这也是我推荐用TF卡的原因。

注意，安装程序不会覆盖一张原本装着其他Linux系统的卡。如果TF卡以前在别的设备上用过，请先在电脑上清空它。

### 第二步：安装OpenWrt

```bash
./install.sh
```

安装程序自带中文，开始时选择中文即可。接下来按提示依次选择：

- **安装位置**：选SD卡。卡会被格式化，内部存储上只会改动`boot_b`（或`boot_a`）与`misc`这两个很小的分区。请在**关机状态下插卡**，开机后再插需要重启才能识别。
- **安装系统**：选OpenWrt。脚本会问要原版还是带MU300控制面板（可看信号、收发短信、锁频段）的版本，按需选择即可，我用的是原版。
- **内核版本**：选**6.18**（主线内核）。后面要把USB-C口切换成主机模式，只有主线内核支持；RTL8811CU/RTL8821CU的`rtw88`驱动也已经包含在较新的6.18内核中。如果之前已经装成了5.4，可在OpenWrt里执行`mu300-update kernel 6.18`后重启切换；若原本用的是旧版6.18内核，建议先执行一次`mu300-update apply`升级内核，确保包含`rtw88`模块。
- **是否默认启动Linux**：选“是”。这样插着TF卡就会直接进OpenWrt；拔掉卡，或者OpenWrt连续5次启动失败，F50会自动退回安卓。放在车上不方便接电脑，默认进OpenWrt省事很多。
- **设置root密码**。

确认选项后，脚本会下载镜像并从F50上提取Wi-Fi与基带固件，列出即将写入的清单，确认无误后输入`INSTALL`即可开始写入，完成后自动重启进入OpenWrt。

如果原厂安卓做过OTA升级，两个槽位的启动链可能不一致。安装程序会自动把安卓槽位的启动链复制到Linux槽位并读回校验，否则进入OpenWrt约290秒后，F50会被电源管理看门狗直接断电。这一步全自动完成，写入前的清单里会写明。

### 第三步：登录OpenWrt

等一分钟左右，电脑通过USB网络直接登录即可：

```bash
ssh root@192.168.77.1
```

也可以在浏览器打开`http://192.168.77.1`进入LuCI。F50广播的Wi-Fi热点沿用了原厂安卓的名称和密码。

以后想切回安卓，在OpenWrt里执行`mu300-next-boot android`再重启即可。

## 配置蓝牙、USB主机与网卡驱动

趁F50现在还用USB连着电脑，把蓝牙、USB主机模式、网卡驱动和下一节的CarBridge全部装完，最后再一次性关机换上转接头。这样电脑不需要中途切Wi-Fi，传文件也最顺手。

下面要通过`apk`安装软件包，所以先让F50连上外网：插一张SIM卡走5G，或者在LuCI里先连一下家里的Wi-Fi都可以。

mu300-linux的OpenWrt镜像默认不会启动F50的蓝牙，也没开启USB主机模式。我把F50跑CarBridge所需的四项底层配置整理成了一个脚本[f50-openwrt-extras](https://github.com/karllee830/f50-openwrt-extras)，装好后都会作为系统服务开机自动运行。在电脑上下载脚本、拷到F50上并一次性安装：

```bash
curl -fLO https://raw.githubusercontent.com/karllee830/f50-openwrt-extras/main/f50-extras.sh
scp -O f50-extras.sh root@192.168.77.1:/tmp/
ssh root@192.168.77.1 sh /tmp/f50-extras.sh install
```

`install`默认会装上全部四项（如果只需要其中几项，也可以在`install`后只写对应名称，例如`install bluetooth usb-host`）：

- **bluetooth**：缺`bluez-daemon`和`dbus`时自动安装，按顺序加载`sprdbt_tty`驱动、用`mu300-bt-init`写入参数，再通过`btattach`将蓝牙控制器挂成`hci0`，之后每次开机自动启动。
- **le-resolution**：修复一个主线内核与F50蓝牙控制器（SC2355）之间的LE连接问题。主线内核会让控制器自己解析“私有地址”，而这颗控制器打开解析后会把用私有地址广播的车机报成`00:00:00:00:00:00`，导致CarBridge能扫到车机，却总在40秒后连接失败。我在用安卓平板上的车机端测试时撞上了这个坑，我那台零跑C10原车车机用的是固定地址，没有碰到。这项服务会在系统开启控制器解析时将其关闭，改由内核自行处理；启动前也会先检测当前内核，如果上游已经修复便什么都不做，长期留着没有副作用。
- **usb-host**：F50的USB-C口默认是“设备”模式，接上带PD供电口的转接头时其实可以当主机用，只是要在开机时切换过去。这项服务从**下次开机**起生效，所以此刻电脑通过USB连着的SSH不会断开。
- **wifi-awake**：规避目前主线`rtw88`驱动的网卡卡死问题。网卡空闲时，驱动会给它断电，下次扫描或连接前再重新上电并重载固件；RTL8811CU/RTL8821CU网卡有时会在重新上电时不再响应，日志里刷出大量`status: -71`，CarBridge再也连不上车机的Wi-Fi，只能重新插拔恢复。在驱动修好之前，这项服务会给网卡挂一个不收包的监听接口，让它插着时一直保持上电。

装完后检查一下状态：

```bash
ssh root@192.168.77.1 sh /tmp/f50-extras.sh status
```

看到四个服务均已安装并启用，`hci0`一行显示`UP RUNNING`，就说明蓝牙已经起来了；后面几行还会显示当前内核需不需要`le-resolution`。

接着安装USB无线网卡的固件与模式切换工具，并配置驱动开机自动加载。RTL8811CU和RTL8821CU在主线内核里共用`rtw88_8821cu`驱动，需要`rtl8821ce-firmware`提供固件；而绿联AC650这类“免驱”网卡刚插上时往往会先伪装成存放Windows驱动的虚拟光驱，装上`usb-modeswitch`后系统会自动把它切成无线网卡：

```bash
ssh root@192.168.77.1 'apk update && apk add rtl8821ce-firmware usb-modeswitch && echo rtw88_8821cu > /etc/modules.d/60-rtw88'
```

## 安装CarBridge

保持F50联网（安装时`apk`会自动补齐`iw`、`wpad-basic-mbedtls`等依赖），前往CarBridge在Github上的[Releases](https://github.com/karllee830/CarBridge/releases)页面下载最新版本的三个安装包：

- `carbridge-<版本>-r1-aarch64_generic-<OpenWrt版本>.apk`：CarBridge主程序，F50对应`aarch64_generic`（例如`carbridge-0.2.0-r1-aarch64_generic-25.12.6.apk`）；
- `luci-app-carbridge-<版本>-r1.apk`：LuCI网页管理界面；
- `luci-i18n-carbridge-zh-cn-<版本>.apk`：网页界面的中文翻译。

拷到F50上安装：

```bash
scp -O carbridge-*.apk luci-*.apk root@192.168.77.1:/tmp/
ssh root@192.168.77.1 'apk add --allow-untrusted /tmp/carbridge-*.apk /tmp/luci-app-carbridge-*.apk /tmp/luci-i18n-carbridge-zh-cn-*.apk'
```

Release里的安装包没有签名，因此必须加上`--allow-untrusted`。

如果前面为了联网，在LuCI里给F50内置Wi-Fi加过连接家里路由器的无线客户端，装完软件包后记得把它删掉或停用，以免拿到车上离开家里Wi-Fi后影响F50自带热点的启动。

### 换上转接头并开机

到这里，需要通过USB直连电脑执行的命令就全部完成了。把F50关机：

```bash
ssh root@192.168.77.1 poweroff
```

拔掉连电脑的线，把F50插到Type-C一分二转接头上，接好USB无线网卡和供电，再通电开机。

从这次开机起，USB-C口进入主机模式，电脑无法再通过USB连接F50的网络或串口控制台。之后连上F50自带的Wi-Fi热点，照样通过`192.168.77.1`访问即可。如果以后需要临时切回USB设备模式，连上热点SSH执行`/etc/init.d/f50-usb-host stop`（或用`sh f50-extras.sh remove usb-host`彻底移除）；拔掉TF卡切回安卓的退路也始终不受影响。

开机等一分钟连上F50的热点，可以顺手执行一次`ssh root@192.168.77.1 iw dev`，确认除了内置的`wlan0`之外，外接的USB无线网卡已经被系统识别（装了`wifi-awake`时还会多出一个`wlawake`开头的监听接口）。

## 在网页里配置与配对

手机或电脑连上F50的Wi-Fi热点，浏览器打开`http://192.168.77.1`，登录LuCI，进入**服务 → CarBridge**。接下来的所有配置都在网页里完成，不用再手动改配置文件。

按顺序做完四步：

1. **选择连接车机的Wi-Fi网卡**：在页面下方的**设置**里找到**连接车机的 Wi-Fi 网卡**，在下拉列表里选中刚插上的USB无线网卡，点页面底部的**保存并应用**。CarBridge会按MAC地址记住这块网卡，自动把它从OpenWrt自己的Wi-Fi里移出，并把接口命名为`carlink0`，以后重启或重新插拔都会自动处理，不再需要手动编辑`/etc/config/wireless`。如果列表里这块网卡后提示“路由器自己的 Wi-Fi 正在用它，选择后会停用”，直接选中保存即可；若无线重载顺带清掉了`wifi-awake`的监听接口，重启一次F50或执行`/etc/init.d/f50-wifi-awake restart`就能补回来。
2. **上传MFi证书**：点CarPlay卡片上的**MFi 证书**按钮，选择`identity.pk8`和`certificate.p7b`并安装。CarBridge会校验私钥和证书是否配套，无误后以仅root可读的权限保存，CarPlay随即自动启动。
3. **配对车机**：在车机上打开Carlink，屏幕上会显示6位验证码。在网页的**车机列表**上方点**配对车机**，输入验证码，再点**开始连接**。配对完成前，请让车机停留在显示验证码的界面。
4. **配对iPhone**：点**配对 iPhone**，在弹出的窗口里点**开始配对 iPhone**。然后在iPhone上打开**设置 → 蓝牙**，轻点“其他设备”下出现的**CarBridge**进行配对，稍等几秒后在弹窗里允许连接CarPlay即可。

之后只要车机和iPhone都在，CarBridge就会自己连上。日常上车把转接头的PD口插上车里的USB供电，F50开机后过一会儿，车机上就会自动弹出CarPlay。

## 日常使用与排查建议

- **全屏与窗口模式校准**：CarPlay支持全屏，也支持车机的横屏窗口和竖屏窗口，用零跑车机上的窗口按钮可以随时切换。首次进入窗口模式时，画面会提示轻触一次屏幕来测量实际显示区域；校准完成后，CarBridge会据此换算合适的DPI与尺寸，让图标和按钮的大小更贴合车机屏幕。如果之后需要重新测量，可以在车机列表对应车机的**高级设置**里点**重新校准**。
- **帧率、编码与导航声音**：在单台车机的**高级设置**里，可以单独调整**帧率**（默认跟随车机，也可以手动指定为60帧/秒）、**H.265 投屏到车机**和**导航声音通道**。编码建议保持默认的**车机声明支持时**或关闭（走H.264），不要轻易切到**始终开启**——零跑C10本身不支持H.265投屏，强行开启会黑屏，而且车内短距Wi-Fi速率远高于CarPlay码率，H.264的清晰度已经足够；如果觉得导航播报时压低音乐音量的逻辑不合习惯，可以把**导航声音通道**改成媒体、电话或AI助手试试。
- **车机断连后未自动重连**：车机只有在Carlink处于等待连接状态时才会主动找CarBridge。如果中途手动断开后没有自动连上，在车机上重新打开Carlink，或者点一下里面的重新连接按钮即可。
- **网卡卡死与日志排查**：如果哪天碰到蓝牙连上了但Wi-Fi一直连不上车机，可以用`logread -e rtw88`看看有没有刷出`status: -71`；真卡住了把USB网卡拔下来重新插上就能恢复（装好`wifi-awake`后正常不会再触发）。其他问题可以直接展开网页最下方的**日志**，或在F50上运行`logread -e carbridge`。需要进一步排查声音、麦克风或连接问题时，点开页面底部的**显示高级设置**，打开**详细日志**开关（写入`/opt/carbridge/log`，上限10MB自动滚动，切换后无需重启），网页里也支持直接**下载详细日志**。

更多功能细节与故障排查，可以参考CarBridge的[说明文档](https://github.com/karllee830/CarBridge/blob/main/docs/README.zh-CN.md)。
