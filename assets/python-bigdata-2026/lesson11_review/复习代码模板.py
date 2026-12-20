# -*- coding: utf-8 -*-
"""第 11 次课期末复习：可直接改参数套用的代码模板。

不依赖数据文件也能导入；直接运行会打印循环、函数、文件、NumPy 的小例子。
Pandas / Matplotlib 模板需要同目录有 门店销售.xlsx 才有输出。
"""

# 1) 循环四件套：累加 / 计数 / 最值 / 筛选
def loop_demo(nums):
    total = 0
    count = 0
    mx = None
    for x in nums:
        total += x
        count += 1
        if mx is None or x > mx:
            mx = x
        if x % 2 == 0:
            print("偶数:", x)
    return count, total, mx, (total / count if count else 0)


# 2) 函数三段：定义 -> 输入校验 -> 调用
def delivery_fee(amount):
    """外送费：基础 8 元；订单 <30 加 5；30~60 加 3；>=60 不加。"""
    if amount < 0:
        raise ValueError("金额不能为负")
    fee = 8
    if amount < 30:
        fee += 5
    elif amount < 60:
        fee += 3
    return fee


def ask_amount():
    try:
        amount = float(input("请输入订单金额："))
    except ValueError:
        print("输入错误")
        return None
    if amount < 0:
        print("输入错误")
        return None
    return amount


# 2b) 整单折扣：先按总量定档，再乘整单原价（不要只给超出部分打折）
def discount_price(price, qty):
    """打印店：<=50 张原价；51~100 张 95 折；>100 张 9 折。"""
    if qty <= 50:
        rate = 1.0
    elif qty <= 100:
        rate = 0.95
    else:
        rate = 0.9
    return price * qty * rate


# 3) 文件：读 orders.txt（姓名,金额），跳过空行与坏行，写 summary.txt
def read_orders(path="orders.txt"):
    valid, invalid = [], 0
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            parts = line.split(",")
            if len(parts) != 2:
                invalid += 1
                continue
            name, amount = parts[0].strip(), parts[1].strip()
            try:
                value = float(amount)
            except ValueError:
                invalid += 1
                continue
            valid.append((name, value))
    return valid, invalid


# 4) 列表推导式 / 字典
def list_comp_demo():
    nums = [3, 8, 5, 12, 7, 20]
    doubled = [x * 2 for x in nums if x % 2 == 0]
    return doubled


def word_count(text):
    counts = {}
    for w in text.split():
        counts[w] = counts.get(w, 0) + 1
    return {k: v for k, v in counts.items() if v >= 2}


# 5) NumPy
def numpy_demo():
    import numpy as np
    a = np.arange(12).reshape(3, 4)
    return a.shape, a.size, a[2, 1], a.sum(axis=0), a[a > 5]


# 6) Pandas 十步（需要 门店销售.xlsx 在同目录）
def pandas_template(path="门店销售.xlsx"):
    import pandas as pd
    import matplotlib.pyplot as plt

    df = pd.read_excel(path, parse_dates=["日期"])
    print(df.shape, df.head(3), df.dtypes, df.isnull().sum())
    df.dropna(inplace=True)
    print(df.shape, df["金额"].sum())
    print(df[df["门店"] == "北京"])
    print(df.sort_values("金额", ascending=False, kind="stable").head(3))
    print(df["数量"].max())
    df_sum = df.groupby("品类")["金额"].sum()
    print(df_sum)
    level = pd.cut(df_sum, bins=[0, 660, 800, 1000], labels=["低", "中", "高"])
    print(level.value_counts().sort_index())
    pivot = pd.pivot_table(df, values="数量", index="门店", columns="品类",
                           aggfunc="mean", margins=True, margins_name="总计")
    print(pivot.round(2))
    plt.rcParams["font.sans-serif"] = ["SimHei"]
    plt.rcParams["axes.unicode_minus"] = False
    df_sum.plot.bar(figsize=(7, 4), color="#4f7fa8", rot=0)
    plt.title("品类销售额：水果最高")
    plt.xlabel("品类"); plt.ylabel("销售额（元）")
    plt.tight_layout(); plt.savefig("图_品类销售额.png", dpi=160); plt.show()


if __name__ == "__main__":
    print("循环:", loop_demo([78, 92, 85, 60]))
    print("列表推导式:", list_comp_demo())
    print("词频:", word_count("apple banana apple cherry banana apple"))
    print("NumPy:", numpy_demo())
    valid, invalid = read_orders()
    print("文件:", valid, "invalid =", invalid,
          "total =", sum(v for _, v in valid), "avg =", sum(v for _, v in valid) / len(valid))
    for amount in (25, 45, 80):
        print("外送费", amount, "->", delivery_fee(amount))
    for price, qty in ((4, 50), (4, 60), (4, 120)):
        print("整单折扣", price, qty, "->", discount_price(price, qty))
