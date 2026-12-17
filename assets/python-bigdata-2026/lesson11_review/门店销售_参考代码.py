# -*- coding: utf-8 -*-
"""第 11 次课复习：门店销售.xlsx 参考代码（与页面第 3 站一一对应）。

运行前提：本文件与 门店销售.xlsx 在同一目录；已安装 pandas、openpyxl、matplotlib。
运行后在当前目录生成 图_门店销售额.png、图_品类销售额.png。
"""
from pathlib import Path

import pandas as pd
import matplotlib
matplotlib.use("Agg")  # 保存图片用；课堂演示可删掉这行
import matplotlib.pyplot as plt

BASE = Path(__file__).resolve().parent
DATA = BASE / "门店销售.xlsx"

# 1. 读表与体检
df = pd.read_excel(DATA, parse_dates=["日期"])
print("1. shape:", df.shape)              # (15, 6)
print(df.head(3))
print("dtypes:\n", df.dtypes)
print("缺失值:\n", df.isnull().sum())     # 单价 1

# 2. 原地清洗
df.dropna(inplace=True)
print("\n2. 清洗后 shape:", df.shape)     # (14, 6)
print("总金额:", df["金额"].sum())         # 2220
print("品类汇总:\n", df.groupby("品类")["金额"].sum())

# 3. 筛选与排序
bj = df[df["门店"] == "北京"]
print("\n3. 北京记录数:", len(bj))         # 6
print("北京且金额>150 的记录数:", len(df[(df["门店"] == "北京") & (df["金额"] > 150)]))  # 4
print(df.sort_values("金额", ascending=False).head(3)[["日期", "门店", "品类", "金额"]])

# 4. 最值、分组、Series
print("\n4. 数量最大值:", df["数量"].max())  # 40
df_sum = df.groupby("品类")["金额"].sum()
print(df_sum)
print("df_sum 类型:", type(df_sum).__name__)  # Series

store = df.groupby("门店", as_index=False)["金额"].sum()
print(store.sort_values("金额", ascending=False))
# 北京 1080 / 上海 597 / 广州 543

# 5. 分档
bins = [0, 660, 800, 1000]
labels = ["低", "中", "高"]
level = pd.cut(df_sum, bins=bins, labels=labels)
print("\n5. 分档:\n", level)
print(level.value_counts().sort_index())    # 低 1 / 中 1 / 高 1

# 6. 透视：均值 + 总计行 + 总计列
pivot = pd.pivot_table(
    df, values="数量", index="门店", columns="品类",
    aggfunc="mean", margins=True, margins_name="总计",
)
pivot = pivot.reindex(["北京", "上海", "广州"])[["水果", "零食", "饮料", "总计"]]
print("\n6. 透视表:\n", pivot.round(2))

# 7. 用 df_sum 画柱状图
plt.rcParams["font.sans-serif"] = ["SimHei"]
plt.rcParams["axes.unicode_minus"] = False

df_sum.plot.bar(figsize=(7, 4), color="#4f7fa8", rot=0)
plt.title("品类销售额：水果最高")
plt.xlabel("品类")
plt.ylabel("销售额（元）")
plt.tight_layout()
plt.savefig(BASE / "图_品类销售额.png", dpi=160)
plt.close()

# 8. 按日汇总画柱状图（与页面“画图四步”一致）
daily = df.set_index("日期")["金额"].resample("D").sum()
daily_df = daily.reset_index()
fig, ax = plt.subplots(figsize=(8, 4.5), dpi=160)
ax.bar(daily_df["日期"].dt.strftime("%m-%d"), daily_df["金额"], color="#4f7fa8")
ax.set_title("门店日销售额：3 月 3 日最高")
ax.set_xlabel("日期")
ax.set_ylabel("销售额（元）")
ax.set_ylim(0, 620)
for x, y in zip(range(len(daily_df)), daily_df["金额"]):
    ax.text(x, y + 12, f"{y:,.0f}", ha="center", fontsize=9)
fig.tight_layout()
fig.savefig(BASE / "图_门店销售额.png", dpi=160)
plt.close()

# 9. 导出
out = BASE / "门店销售_汇总.xlsx"
with pd.ExcelWriter(out) as writer:
    df_sum.rename("销售额").to_excel(writer, sheet_name="品类汇总")
    store.to_excel(writer, sheet_name="门店汇总", index=False)
print("\n已保存:", out.name, "、图_品类销售额.png、图_门店销售额.png")
