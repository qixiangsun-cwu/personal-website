import pandas as pd
import matplotlib.pyplot as plt

plt.rcParams["font.sans-serif"] = ["SimHei"]
plt.rcParams["axes.unicode_minus"] = False

CSV = "门店销售.csv"

# 1 读表与体检
df = pd.read_csv(CSV, parse_dates=["日期"])
print("1 shape:", df.shape)
print(df.head(3).to_string(index=False))
print("缺失值：")
print(df.isnull().sum().to_string())

# 2 清洗：单价缺失与 0 金额行都不参与分析
clean = df.dropna(subset=["单价"]).copy()
clean = clean[clean["金额"] > 0]
print("2 clean shape:", clean.shape, "总金额:", clean["金额"].sum())

# 3 条件筛选：水果且数量 >= 15
fruit = clean[(clean["品类"] == "水果") & (clean["数量"] >= 15)]
print("3 水果大单：")
print(fruit[["日期", "门店", "品类", "数量", "金额"]].to_string(index=False))

# 4 排序：金额降序前 3
top3 = clean.sort_values("金额", ascending=False).head(3)
print("4 金额前 3：")
print(top3[["日期", "门店", "品类", "金额"]].to_string(index=False))

# 5 分组：各门店销售额
store = clean.groupby("门店", as_index=False)["金额"].sum().sort_values("金额", ascending=False)
print("5 门店销售额：")
print(store.to_string(index=False))

# 6 分档：金额 cut
clean["档位"] = pd.cut(clean["金额"], bins=[0, 150, 200, 300], labels=["小", "中", "大"])
print("6 档位计数：")
print(clean["档位"].value_counts().sort_index().to_string())

# 7 透视：门店 × 品类 的数量
pivot = pd.pivot_table(clean, values="数量", index="门店", columns="品类", aggfunc="sum", fill_value=0).reindex(["北京", "上海", "广州"])
print("7 透视表：")
print(pivot.to_string())

# 8 按日汇总并画图
daily = clean.groupby("日期", as_index=False)["金额"].sum()
print("8 日销售额：")
print(daily.to_string(index=False))

fig, ax = plt.subplots(figsize=(8, 4.5), dpi=160)
ax.bar(daily["日期"].dt.strftime("%m-%d"), daily["金额"], color="#4f7fa8")
for x, y in zip(range(len(daily)), daily["金额"]):
    ax.text(x, y + 8, f"{y:,.0f}", ha="center", fontsize=9, color="#333")
ax.set_title("门店日销售额：3 月 3 日最高")
ax.set_xlabel("日期")
ax.set_ylabel("销售额（元）")
ax.set_ylim(0, daily["金额"].max() * 1.18)
ax.spines[["top", "right"]].set_visible(False)
fig.tight_layout()
fig.savefig("图_门店销售额.png")
plt.close(fig)
print("已保存 图_门店销售额.png")

