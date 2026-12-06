# Comb Works GSB-489 交付包

完整说明见 **[`交接与复验报告.md`](./交接与复验报告.md)**（中文，含矩阵、次序、几何推导、窗口表与全部结论）。机器索引见 `chain-manifest.json`（32+ 产物的 sha256 与同一上游真束血缘）。

## 一句话结论

- 交接前缀 `01-handoff-prefix-A1-B4.json`：原托 **Standard ST-463**，16/16 真孔读数，已锁 **A→1、B→4**（未擦锁）。
- 完整真读下四根线与四孔恰有两个配齐续法：**α = C2 D3（偏载 9、交叠 2，交点 BC@2、BD@4，少压叠班，已采用并盖章 `…-1.4.2.3`）**；**β = C3 D2（偏载 6、交叠 3 三点共点，保偏载班，盖章 `…-1.4.3.2`）**。
- 同一 α 真束三套实梳：**Flat 接**（`07` accept）、**Shifted 退**（`10` reject，首超窗物理 1.5–4.5：BC@2、BD@4 两对）、**Covered 待读**（`13` ticks `[3,null]`，被罩第二标须补读）。三份结果同溯印章 `c5a9ea0d-f976-4e99-adbe-12797d72a949-1.4.2.3`。
- Split SP-498 计数图与 Standard 字节相同但矩阵不同：A、B 同争孔 1，阻因存档 `04-split-contention-blocker.json`。
- 校验：原厂测试 30/30、真实 UI 链路 35/35、产物回放 37/37，均通过；`src/` 未改动。

## 复开 / 复跑

```bash
cd /workspace && python3 -m http.server 8901 --bind 127.0.0.1 --directory /workspace
# 浏览器打开 http://127.0.0.1:8901/index.html → Open bench → 01-handoff-prefix-A1-B4.json（390px 窄屏已实测）
python3 /workspace/tools/run_chain.py     # 真实页面全链路重放（Playwright + 自带 Chromium）
node /workspace/tools/verify_chain.mjs     # 产物独立回放校验
node --test /workspace/test/comb.test.mjs  # 台体原厂测试
```

## 关键文件

| 用途 | 文件 |
|---|---|
| 交接工单（手机开单前缀） | `01-handoff-prefix-A1-B4.json` |
| Standard / Split 真孔读数 | `02-standard-socket-reads-16.csv`、`03-split-socket-reads-16.csv` |
| Split 争孔阻因 | `04-split-contention-blocker.json` |
| 采用 α 台包 + 路线单 | `05-adopted-alpha-bench-sealed.json`、`06-sealed-route-A1B4C2D3.csv` |
| Flat 接 / Shift 退 slip 与台包 | `07`/`08`、`10`/`11` |
| Covered 待读包 | `13-comb-covered-missing-mark.json` |
| β 保偏载台包 + 路线单 | `14-beta-plan-bench-sealed.json`、`15-sealed-route-beta-A1B4C3D2.csv` |
| 全部次序 / 限位分析 | `continuation-orderings.json`、`limit-analysis.json` |
| 续接检查点 | `checkpoints/flat-after-window1.json`、`checkpoints/shift-after-window1.json`、`checkpoints/covered-after-mark1.json` |
| 图像证据 | `images/`（两盘计数图、手机开单、α/β 画布交点、三梳现场） |
| 运行与校验记录 | `chain-run-log.json`、`chain-manifest.json`、`verify/verification-report.json` |
