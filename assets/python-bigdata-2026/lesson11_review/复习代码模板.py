# 期末复习代码模板（可直接套用）
# 说明：这是通用骨架，不是某道试题的答案。

# ========== 1. 函数骨架：参数 + 判断 + return ==========
def shipping(weight, rate=8):
    if weight <= 0:
        return 0
    if weight <= 3:
        return weight * rate
    return 3 * rate + (weight - 3) * rate * 0.8


print(shipping(2))   # 16
print(shipping(5))   # 36.8


# ========== 2. 循环四件套：初值、条件、循环体、更新 ==========
total = 0
i = 1
while i <= 100:
    if i % 3 == 0:
        total += i
    i += 1
print(total)          # 1683


# ========== 3. Pandas 一条流水线 ==========
import pandas as pd

df = pd.read_csv("门店销售.csv", parse_dates=["日期"])
clean = df.dropna(subset=["单价"])
clean = clean[clean["金额"] > 0]

print(clean.shape)                                   # (14, 6)
print(clean.groupby("门店", as_index=False)["金额"].sum().sort_values("金额", ascending=False))
clean["档位"] = pd.cut(clean["金额"], bins=[0, 150, 200, 300], labels=["小", "中", "大"])
print(clean["档位"].value_counts().sort_index())


# ========== 4. Matplotlib 四步 ==========
import matplotlib.pyplot as plt

plt.rcParams["font.sans-serif"] = ["SimHei"]
plt.rcParams["axes.unicode_minus"] = False

daily = clean.groupby("日期", as_index=False)["金额"].sum()
fig, ax = plt.subplots(figsize=(8, 4.5), dpi=160)
ax.bar(daily["日期"].dt.strftime("%m-%d"), daily["金额"], color="#4f7fa8")
ax.set_title("门店日销售额：3 月 3 日最高")
ax.set_xlabel("日期")
ax.set_ylabel("销售额（元）")
for x, y in zip(range(len(daily)), daily["金额"]):
    ax.text(x, y + 8, f"{y:,.0f}", ha="center", fontsize=9)
fig.tight_layout()
fig.savefig("图_门店销售额.png", dpi=160)
plt.show()


