# -*- coding: utf-8 -*-
"""第 10 次课：Pandas 总复习 + 六个订单可视化案例（完整可运行版）
用法：把 订单.xlsx 与本文件放同一目录，运行 python 第10次课_六个案例.py
输出：case1_daily.png ... case6_dashboard.png，并在终端打印关键数字。
环境：Python 3.10+，pandas、openpyxl、matplotlib。
"""
import matplotlib
matplotlib.use("Agg")
import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import pandas as pd

plt.rcParams["font.sans-serif"] = ["SimHei", "Microsoft YaHei"]
plt.rcParams["axes.unicode_minus"] = False

# ---------- 0. 读入与清洗（六个案例共用） ----------
df = pd.read_excel("订单.xlsx")
df["订单日期"] = pd.to_datetime(df["订单日期"])
print("原始行数：", len(df))

clean = df.dropna(subset=["商品名称", "单价", "数量"]).copy()
clean = clean[clean["金额"] > 0].copy()
clean["金额"] = clean["单价"] * clean["数量"]
clean["星期"] = clean["订单日期"].dt.dayofweek.map(
    dict(enumerate(["周一", "周二", "周三", "周四", "周五", "周六", "周日"]))
)
print("清洗后行数：", len(clean), " 总金额：", round(clean["金额"].sum(), 2))

daily = clean.groupby(clean["订单日期"].dt.date)["金额"].sum()
daily.index = pd.to_datetime(daily.index)
daily = daily.sort_index()
roll7 = daily.rolling(7).mean()

# ---------- 1. 日销售额 + 7 日移动平均 ----------
fig, ax = plt.subplots(figsize=(10, 4.6))
ax.bar(daily.index, daily.values, color="#8fb0cc", width=0.8, label="日销售额")
ax.plot(roll7.index, roll7.values, color="#b3392f", lw=2.4, label="7 日移动平均")
mx, mn = daily.idxmax(), daily.idxmin()
ax.scatter([mx, mn], [daily[mx], daily[mn]], s=55,
           color=["#b8860b", "#5d594c"], zorder=5)
ax.annotate(f"最高 {daily[mx]:,.0f} 元\n{mx.month}/{mx.day}",
            (mx, daily[mx]), xytext=(0, 18), textcoords="offset points",
            ha="center", fontsize=10, color="#b8860b")
ax.annotate(f"最低 {daily[mn]:,.0f} 元（{mn.month}/{mn.day}）",
            (mn, daily[mn]), xytext=(-68, 46), textcoords="offset points",
            ha="center", fontsize=9.5, color="#5d594c",
            arrowprops=dict(arrowstyle="-", color="#5d594c", lw=0.9))
ax.set_ylim(0, daily.max() * 1.2)
ax.set_title(f"2 月日销售额：{mx.day} 日冲高，{mn.day} 日触底", pad=14)
ax.set_xlabel("日期")
ax.set_ylabel("销售额（元）")
ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:,.0f}"))
ax.spines[["top", "right"]].set_visible(False)
ax.legend(frameon=False, loc="upper right")
plt.tight_layout()
plt.savefig("case1_daily.png", dpi=160, bbox_inches="tight")
plt.close(fig)

# ---------- 2. 商品销售额结构 ----------
by_goods = clean.groupby("商品名称")["金额"].sum().sort_values(ascending=False)
share = by_goods / by_goods.sum() * 100
print(by_goods.round(2).to_string())
print(share.round(1).to_string())

fig, ax = plt.subplots(figsize=(10, 4.2))
colors = ["#b8860b"] + ["#4f7fa8"] * (len(by_goods) - 1)
bars = ax.barh(by_goods.index[::-1], by_goods.values[::-1],
               color=colors[::-1], height=0.62)
ax.set_title("各商品销售额：运动服接近三成，围巾不足 5%", pad=12)
ax.set_xlabel("销售额（元）")
ax.bar_label(bars, labels=[f"{v:,.0f} 元｜{s:.1f}%"
                           for v, s in zip(by_goods.values[::-1], share.values[::-1])],
             padding=6, fontsize=10)
ax.set_xlim(0, by_goods.max() * 1.32)
ax.xaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:,.0f}"))
ax.spines[["top", "right"]].set_visible(False)
plt.tight_layout()
plt.savefig("case2_product.png", dpi=160, bbox_inches="tight")
plt.close(fig)

# ---------- 3. 周内客单价 ----------
wd = clean.groupby("星期").agg(客单价=("金额", "mean"), 订单数=("金额", "count"))
wd = wd.reindex(["周一", "周二", "周三", "周四", "周五", "周六", "周日"])
print(wd.round(2).to_string())

fig, ax = plt.subplots(figsize=(9, 4.4))
bars = ax.bar(wd.index, wd["客单价"], color="#8fb0cc", width=0.62)
ax.bar(["周三"], [wd.loc["周三", "客单价"]], color="#b8860b", width=0.62)
for i, (n, row) in enumerate(wd.iterrows()):
    ax.text(i, row["客单价"] + 120, f"{row['客单价']:,.0f}\n{int(row['订单数'])} 单",
            ha="center", va="bottom", fontsize=9.5)
ax.set_title("一周里哪天下单最「贵」：周三客单价最高，周五最低", pad=12)
ax.set_ylabel("平均每单金额（元）")
ax.set_ylim(0, wd["客单价"].max() * 1.22)
ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:,.0f}"))
ax.spines[["top", "right"]].set_visible(False)
plt.tight_layout()
plt.savefig("case3_weekday.png", dpi=160, bbox_inches="tight")
plt.close(fig)

# ---------- 4. 数量 × 金额散点 ----------
print("数量与金额相关系数：", round(clean["数量"].corr(clean["金额"]), 3))
palette = {"运动服": "#1f3864", "卫衣": "#306998", "休闲鞋": "#2e7d32",
           "T恤": "#b8860b", "围巾": "#b3392f"}
fig, ax = plt.subplots(figsize=(9, 5))
for name, g in clean.groupby("商品名称"):
    ax.scatter(g["数量"], g["金额"], s=22, alpha=0.6, label=name,
               color=palette[name], edgecolors="none")
ax.set_title(f"每单数量与订单金额：同是 20 件，金额能差出好几倍"
             f"（r = {clean['数量'].corr(clean['金额']):.2f}）", pad=12)
ax.set_xlabel("每单数量（件）")
ax.set_ylabel("订单金额（元）")
ax.legend(title="商品", frameon=False, ncol=2, loc="upper left")
ax.spines[["top", "right"]].set_visible(False)
plt.tight_layout()
plt.savefig("case4_qty_amount.png", dpi=160, bbox_inches="tight")
plt.close(fig)

# ---------- 5. 金额分布：直方图 + 箱线图 ----------
mean_v, med_v = clean["金额"].mean(), clean["金额"].median()
print("金额均值 / 中位数：", round(mean_v, 2), round(med_v, 2))

fig, axes = plt.subplots(2, 1, figsize=(9, 7.8), gridspec_kw={"height_ratios": [1.2, 1]})
axes[0].hist(clean["金额"], bins=30, color="#8fb0cc", edgecolor="white")
axes[0].axvline(mean_v, color="#b3392f", ls="--", label=f"均值 {mean_v:,.0f}")
axes[0].axvline(med_v, color="#b8860b", ls="-.", label=f"中位数 {med_v:,.0f}")
axes[0].set_title("订单金额右偏：均值被高额订单拉高，半数订单在 1,053 元以下", pad=10)
axes[0].set_xlabel("订单金额（元）")
axes[0].set_ylabel("订单数")
axes[0].legend(frameon=False)
axes[0].spines[["top", "right"]].set_visible(False)

names = sorted(clean["商品名称"].unique())
data = [clean.loc[clean["商品名称"] == n, "金额"] for n in names]
bp = axes[1].boxplot(data, patch_artist=True, widths=0.55)
for patch, n in zip(bp["boxes"], names):
    patch.set_facecolor(palette[n])
    patch.set_alpha(0.55)
axes[1].set_xticklabels(names)
axes[1].set_title("分商品看金额分布：运动服箱体最高，T 恤最集中", pad=10)
axes[1].set_ylabel("订单金额（元）")
axes[1].spines[["top", "right"]].set_visible(False)
plt.tight_layout()
plt.savefig("case5_dist.png", dpi=160, bbox_inches="tight")
plt.close(fig)

# ---------- 6. 2×2 看板 ----------
fig, axes = plt.subplots(2, 2, figsize=(11, 7.6))
fig.suptitle(f"订单数据分析看板 · {clean['订单日期'].dt.to_period('M').iloc[0]} · "
             f"{len(clean)} 笔有效订单", fontsize=14, y=0.98)

ax = axes[0, 0]
ax.bar(daily.index, daily.values, color="#8fb0cc", width=0.8)
ax.plot(roll7.index, roll7.values, color="#b3392f", lw=2)
ax.xaxis.set_major_locator(mdates.DayLocator(interval=7))
ax.xaxis.set_major_formatter(mdates.DateFormatter("%m-%d"))
ax.set_title("① 日销售额与 7 日均线")
ax.set_ylabel("销售额（元）")
ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:,.0f}"))
ax.spines[["top", "right"]].set_visible(False)

ax = axes[0, 1]
ax.barh(by_goods.index[::-1], by_goods.values[::-1], color="#306998", height=0.6)
ax.set_title("② 各商品销售额占比")
ax.set_xlabel("销售额（元）")
for i, v in enumerate(by_goods.values[::-1]):
    ax.text(v + 1500, i, f"{v / by_goods.sum() * 100:.1f}%", va="center", fontsize=9)
ax.set_xlim(0, by_goods.max() * 1.18)
ax.xaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:,.0f}"))
ax.spines[["top", "right"]].set_visible(False)

ax = axes[1, 0]
ax.bar(wd.index, wd["客单价"], color="#8fb0cc", width=0.62)
ax.bar(["周三"], [wd.loc["周三", "客单价"]], color="#b8860b", width=0.62)
ax.set_title("③ 周内客单价")
ax.set_ylabel("平均每单金额（元）")
ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:,.0f}"))
ax.spines[["top", "right"]].set_visible(False)

ax = axes[1, 1]
ax.hist(clean["金额"], bins=30, color="#8fb0cc", edgecolor="white")
ax.axvline(mean_v, color="#b3392f", ls="--", label=f"均值 {mean_v:,.0f}")
ax.axvline(med_v, color="#b8860b", ls="-.", label=f"中位数 {med_v:,.0f}")
ax.set_title("④ 订单金额分布（虚线为均值/中位数）")
ax.set_xlabel("订单金额（元）")
ax.set_ylabel("订单数")
ax.legend(frameon=False, fontsize=8)
ax.spines[["top", "right"]].set_visible(False)

plt.tight_layout(rect=[0, 0, 1, 0.95])
plt.savefig("case6_dashboard.png", dpi=160, bbox_inches="tight")
plt.close(fig)
print("完成：case1—case6 共 6 张图已保存。")



