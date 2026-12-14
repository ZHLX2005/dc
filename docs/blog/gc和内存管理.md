# gc和内存管理
# 程序对象序列化   func/线程/os句柄

# 匿名内部类
![Pasted image 20261214193737.png](<./assets/Pasted image 20261214193737.png>)

## java的闭包
![Pasted image 20261214193756.png](<./assets/Pasted image 20261214193756.png>)
## go的闭包
![Pasted image 20261214193808.png](<./assets/Pasted image 20261214193808.png>)

## go指针

![Pasted image 20261214194019.png](<./assets/Pasted image 20261214194019.png>)


# 栈上分配
![Pasted image 20261214194105.png](<./assets/Pasted image 20261214194105.png>)

# Runable对象
![Pasted image 20261214194126.png](<./assets/Pasted image 20261214194126.png>)


# 无锁技术
![Pasted image 20261214195517.png](<./assets/Pasted image 20261214195517.png>)

## FAA是什么无锁技术

用它搭出来的计数器才是无锁的——而且比无锁更强，是 **wait-free（无等待）**：每个线程都能在有限步内完成，不需要重试。
- 原子计数器
- |x86-64|`LOCK XADD`|`LOCK` 前缀锁缓存行（P6 之后不再锁总线）|
- 伪共享问题
- FAA 的瓶颈不在 ALU，而在缓存一致性协议。
![Pasted image 20261214195918.png](<./assets/Pasted image 20261214195918.png>)
##  LongAdder 模式：动态扩容 + 哈希探测
Java 的 `LongAdder` 是这个思路的教科书实现：

- `base` 变量 + `Cell[]` 数组（`@Contended` 填充）
- 先尝试 CAS 改 `base`，失败了才去 `cells[hash(threadId) & mask]`
- 检测到冲突就把数组扩容（上限 ≥ CPU 数）
- `sum()` 遍历所有 cell
# 伪共享


# GC
## **ARC（Automatic Reference Counting，自动引用计数）**。

编译器在编译期就往代码里插好了 `retain` / `release`
1. 代价:
![Pasted image 20261214200516.png](<./assets/Pasted image 20261214200516.png>)
2. [attch-md1：Swift ARC 的编译产物逐行解读](./gc和内存管理/SIL.md)


# 读写屏障

# 回收优化的逃逸分析
# 跨代
![Pasted image 20261214235039.png](<./assets/Pasted image 20261214235039.png>)
##  跨代引用的Remenvered Set和card table

# 带有region相关概念的GC
# CMS回收器


# ZGC


# Go的Runtime

