# 词灵星穹：精灵进化远征 · LexiStar CN Junior

> 面向中国小学六年级 → 速通初中三年（2022 版义务教育英语新课标 + 全国中考）词汇的跨端精灵进化背单词游戏。
>
> A fast-mastery vocabulary adventure helping Chinese Grade 6 students conquer all 3 years of Junior High (Grades 7–9 / Zhongkao) English vocabulary through companion evolution, FSRS-5 spaced repetition, offline neural US/UK-diff audio, and parent A4 print worksheets.

[![CI](https://github.com/eddellar/lexistar-cn-junior/actions/workflows/ci.yml/badge.svg)](https://github.com/eddellar/lexistar-cn-junior/actions/workflows/ci.yml)

---

## 🚀 立即游玩与下载 · Quick Start

- **🌐 浏览器免安装在线玩（手机 / iPad / 电脑三端自适应）**：
  **https://lexistar.edde.top**
  *(纯静态本地存档，访客进度保存在各自浏览器中，互不干扰，支持 `LXS1:` 跨设备转移码；过渡期并行保留旧入口 `https://lexistar-cn-junior.eddellarus.workers.dev` 供导出本地存档)*
- **📦 Windows 绿色便携版（免装 Node.js，纯离线可玩，进度存 `userdata\save.json`）**：
  前往右侧 [**Releases → v1.1.0**](https://github.com/eddellar/lexistar-cn-junior/releases/tag/v1.1.0) 下载 `LexiStar-CN-Junior-Portable-v1.1.zip`，解压后双击 `Start-LexiStar.bat` 即玩！

---

## 📸 实机截图 · Screenshots

| 星穹主页与词灵进化 | 道馆无倒计时对战与音节拆分 |
| :---: | :---: |
| ![Hub Desktop](docs/screenshots/hub-desktop.png) | ![Battle Arena](docs/screenshots/battle-desktop.png) |

| 5 合 1 净化中心 · 全手动拼写 LCS 纠错 | 家长进度看板与 A4 纸质默写单 |
| :---: | :---: |
| ![Review Spelling](docs/screenshots/review-spelling.png) | ![Parent Dashboard](docs/screenshots/parent-dashboard.png) |

<p align="center">
  <img src="docs/screenshots/mobile-hub.png" alt="Mobile Portrait View" width="280" />
</p>

---

## ✨ 核心特色 · Features

1. **紧扣 2022 新课标 + 中考完整词库（2,350 词条 + 80 组不规则动词）**：
   - **小学衔接稳固层（550 词）**：配套 5 分钟 36 题小升初摸底测验（含拟词防瞎蒙），稳会的小学词一键跳过，直奔初中盲区；
   - **初一核心（500 词）→ 初二提分分水岭（550 词）→ 初三中考冲刺（500 词）→ 中考必考固定短语（250 组）**；
   - **80 组初中高频不规则动词三态速查表**（按 `AAA / ABA / ABB / ABC` 记忆规律分组，每组均可点播真人三态连读）。
2. **三系初始词灵 × 4 阶进化远征（12 座中考话题道馆）**：
   - 开局三选一：**🔥 炎曜狐** / **💧 澜灵鲸** / **🌿 翠叶鹿**（另外两位随初一、初二通关自动结缘解锁），每只拥有小学萌芽 → 初一进阶 → 初二觉醒 → 初三传说 4 阶进化形态；
   - 错词自动化作「迷雾词灵」进入当轮回炉与净化舱，把“纠错”变成充满成就感的收服体验。
3. **阶梯式“四会”贯通 + FSRS-5 + 全程无倒计时**：
   - **彻底取消强制倒计时与自动跳页**：答完保留完整词卡（彩色音节拆分、词根/易混速记口诀、词形变化、中考例句与搭配），孩子看透后手动点「继续」；
   - 新词先用听音+语境快刷提速，巩固与道馆 Boss 阶逐步解锁 **中考完形、词形变化工坊、音节拼块、经典中考首字母填空、空白全手动拼写与易混词对决**。
4. **🧪 5 合 1 词灵净化中心（0 新词独立复习）+ 4 档立体声助记轻音乐**：
   - 🃏 翻牌主动回忆（支持纯听音盲测）/ ✍️ 空白全手动拼写听写（禁自动纠错、逐字母绿/红/黄 LCS 纠错、国内中考美式/英式合法拼写均判对）/ ⚡ 无剧情专项刷题 / 🎧 离线美音磨耳朵连播（`0.85x`/`1.0x`）/ 🗂️ 词表证物本；
   - 内置巴洛克慢板钢琴 / 午后细雨电钢 / 星殿静谧竖琴 / 纯细雨白噪音 4 档离线助记轻音乐，播单词语音时自动柔和闪避。
5. **📊 家长进度看板 + 🖨️ 一键生成 A4 纸质默写单**：
   - 本地统计 14 天打卡日历、各年级掌握率、拼写准确率与 Top 30 顽固迷雾词；
   - 一键输出标准双栏 **A4 学生默写单 + 家长标准答案核对页**（支持直接打印或另存 PDF）。

---

## 🛠️ 本地开发与构建 · Development

```bash
npm install
npm run dev                  # 启动本地开发服务器 (http://127.0.0.1:4178)
npm run typecheck            # TypeScript 严格类型检查
node scripts/validate-schema.mjs --require-audio  # 词库与离线音频全量校验
npm run build                # 生产构建至 dist/
npm run build:portable       # 打包 Windows 免安装绿色便携 ZIP 与 Cloudflare 静态目录
```

---

## 📜 分层开源协议 · Licensing

- **源代码与脚本（`src/`, `scripts/`, `portable/`）**：[MIT License](LICENSE)
- **原创精灵立绘、场景原画、离线语音、助记轻音乐与实机截图（`public/assets/`, `docs/screenshots/`）**：[CC BY-NC-SA 4.0](LICENSE-CONTENT)（禁止商用倒卖）
- **结构化词库与不规则动词 JSON 数据集（`public/data/*.json`）**：[CC BY-SA 4.0](public/data/DATA_LICENSE.md)（遵循上游开放语言资源共享义务）

---

## 🔗 姊妹项目 · Related Projects

- [**《狮城转学生：校园大侦探》 (`lion-city-transfer`)**](https://github.com/eddellar/lion-city-transfer) — 面向中国初三升新加坡中四（GCE O-Level 1184 英语 + 数理化 2,750 词）的校园推理词汇冒险
- [**Signal-Breaker SG4 (`signal-breaker-sg4`)**](https://github.com/eddellar/signal-breaker-sg4) — 新加坡中四 O-Level 2,150 词极速 FSRS 冲刺训练器
