# 第 10 次课 · 六个订单案例资料包

## 文件

| 文件 | 用途 |
|---|---|
| 订单.xlsx | 原始数据，310 行 × 7 列；含 5 行商品信息缺失、金额为 0 的记录 |
| 第10次课_六个案例.py | 从清洗到 2×2 看板的完整脚本；运行后打印关键数字，保存 case1—case6 六张 PNG |
| 五个提示词.md | 数据体检、单图、看板、审查纠错、图注结论五段提示词 |

## 运行方法

1. 确认已安装 Python 3.10+，以及 pandas、openpyxl、matplotlib：
   ```bash
   pip install pandas openpyxl matplotlib
   ```
2. 把 `订单.xlsx` 与 `第10次课_六个案例.py` 放在同一个文件夹。
3. 在该文件夹运行：
   ```bash
   python 第10次课_六个案例.py
   ```
4. 终端会打印行数、总金额、商品结构、周内客单价、相关系数、均值/中位数；当前目录生成：
   - case1_daily.png
   - case2_product.png
   - case3_weekday.png
   - case4_qty_amount.png
   - case5_dist.png
   - case6_dashboard.png

## 预期结果（用于核对）

- 原始 310 行；清洗后 305 行，总金额 418,372.63 元。
- 商品销售额：运动服 120,015.00（28.7%）、卫衣 101,164.46（24.2%）、休闲鞋 89,780.40（21.5%）、T 恤 87,569.93（20.9%）、围巾 19,842.84（4.7%）。
- 周内客单价：周三 1,668.57 元最高，周五 1,060.89 元最低。
- 数量与金额相关系数 0.558；金额均值 1,371.71 元，中位数 1,052.80 元。

## 环境说明

- 本机实测：Python 3.10.20 + pandas 2.3.3 + matplotlib 3.10.9。
- 脚本使用 Windows 的 SimHei 字体；macOS / Linux 请把脚本开头的
  `plt.rcParams["font.sans-serif"] = ["SimHei", "Microsoft YaHei"]`
  改成系统里有的中文字体（如 `Arial Unicode MS`、`Noto Sans CJK SC`）。
- 脚本只读 `订单.xlsx`，不会覆盖原文件。
- 第 9 章可视化示例另需 `产量.csv`（GBK 编码）与 `订单_new.xlsx`，见页面下载区。
