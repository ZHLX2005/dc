---
title: attch-md1：Swift ARC 的编译产物逐行解读
description: 《GC 和内存管理》的参考附件，按源码 → SIL → LLVM IR → 汇编逐层看 ARC 的 retain/release
---

:::info 附件
本文是《[GC 和内存管理](../gc和内存管理.md)》的参考附件，配合正文阅读，不单独作为文章发布。
:::

![Pasted image 20261214235443.png](<./assets/Pasted image 20261214235443.png>)

## 先纠正一个前提

**Swift 没有字节码。**​ 它不像 Java 有 `.class`、Python 有 `.pyc`、.NET 有 IL——App 包里不存在任何"可被虚拟机解释执行的中间文件"，Swift 是 AOT 直接编译成机器码的。

Swift 编译链是这样的：

```
Swift 源码
   ↓ 解析
AST
   ↓ SILGen
SIL（Swift Intermediate Language）← 最接近"字节码"的东西
   ↓ IRGen
LLVM IR
   ↓ LLVM 后端
机器码（arm64 / x86-64）
```

**SIL 就是你想看的那个东西**：SSA 形式的中间表示，ARC 的 retain/release 在这里是显式指令，能一行一行读。但它只是编译期产物，不参与分发、不被运行时解释。

下面按你说的走一遍。

---

## 一、源码

```
final class Foo {
    let name: String
    init(name: String) {
        self.name = name
    }
    deinit {
        print("dealloc")
    }
}

func demo() {
    let a = Foo(name: "A")   // ①
    let b = a                // ②
    print(a.name, b.name)    // ③
}                            // ④ b 出作用域，⑤ a 出作用域
```

编译出 SIL：

```
swiftc -emit-silgen -Onone demo.swift   # 看 SILGen 原始产出
swiftc -emit-sil    -Onone demo.swift   # 看经过部分 pass 的 SIL
swiftc -emit-sil    -O     demo.swift   # 看优化后（retain/release 被消掉）
```

> 不同 Swift 版本（5.9 / 6.x）的 SIL 文本有细微差别，下面是 `-Onone` 下的典型形态，指令语义是稳定的。

---

## 二、SIL 逐行

```
sil hidden @$s4main4demoyyF : $@convention(thin) () -> () {
bb0:
  // ---------- ① let a = Foo(name: "A") ----------
  %0 = metatype $@thick Foo.Type
  %1 = string_literal utf8 "A"
  %2 = function_ref @$s4main3FooC4nameACSS_tcfC
  %3 = alloc_ref $Foo
  %4 = apply %2(%1, %3) : $@convention(method) (@owned String, @owned Foo) -> @owned Foo
  debug_value %4 : $Foo, let, name "a"

  // ---------- ② let b = a ----------
  %5 = copy_value %4 : $Foo
  debug_value %5 : $Foo, let, name "b"

  // ---------- ③ print(a.name, b.name) ----------
  %6  = begin_borrow %4 : $Foo
  %7  = ref_element_addr %6 : $Foo, #Foo.name
  %8  = load %7 : $*String
  %9  = begin_borrow %5 : $Foo
  %10 = ref_element_addr %9 : $Foo, #Foo.name
  %11 = load %10 : $*String
  %12 = function_ref @$sSS5printyySaySSGSgtF
  %13 = apply %12(%8, %11) : $@convention(thin) (@guaranteed String, @guaranteed String) -> ()
  end_borrow %9 : $Foo
  end_borrow %6 : $Foo

  // ---------- ④ b 出作用域 ----------
  destroy_value %5 : $Foo

  // ---------- ⑤ a 出作用域 ----------
  destroy_value %4 : $Foo

  %14 = tuple ()
  return %14 : $()
}
```

---

## 三、一行一行解释

### ① `let a = Foo(name: "A")`

|SIL|含义|
|---|---|
|`metatype $@thick Foo.Type`|取出 `Foo` 的类型元数据指针（虚表、反射信息都在里面）|
|`string_literal utf8 "A"`|字符串字面量，静态区里的常量，**不涉及堆分配**​|
|`function_ref @...tcfC`|取构造函数 `Foo.init(name:)` 的函数指针。`tcfC` 是 mangled name 里 `init` 的编码|
|`alloc_ref $Foo`|**在堆上分配对象**。返回值的所有权是 `@owned`，即**调用方持有一个 +1 引用**——这就是"引用计数 = 1"的物理来源|
|`apply %2(%1, %3)`|调用 init。签名 `(@owned String, @owned Foo) -> @owned Foo`：self 以 `@owned` 传入，也以 `@owned` 传出，**所有权转移，不增不减**​|
|`debug_value ... name "a"`|调试信息，把 `%4` 关联到变量名 `a`。不影响运行|

关键点：**`alloc_ref` 就是 +1 的那一次**，不是 `init` 里做了什么。`@owned` 是 SIL 的所有权约定记号，`@guaranteed` 表示"借用，不持有"。

### ② `let b = a`

|SIL|含义|
|---|---|
|`copy_value %4`|**引用计数 +1**。这就是你那段注释里的 `retain`。|

`copy_value` 是 SILGen 阶段的写法，后续 ARC 优化 pass 会把它规范化成 `strong_retain`。你在 `-emit-sil` 里看到的通常是后者：

```
strong_retain %4 : $Foo
```

**这一行就是 ARC 的全部开销所在**——一次原子加法（amd64 上是 `LOCK XADDL`，arm64 上是 `LDADDAL`）。也就是前面聊的 FAA。

### ③ `print(a.name, b.name)`

|SIL|含义|
|---|---|
|`begin_borrow %4`|临时借用 `a`，**不加引用计数**，只是告诉编译器"接下来一段时间我要用这块内存"|
|`ref_element_addr %6, #Foo.name`|算出 `name` 字段的内存地址（偏移量在编译期就定死了）|
|`load %7 : $*String`|从那个地址读出 `String` 值（`String` 是 16 字节的结构体，值语义，读出来是拷贝）|
|`begin_borrow %5` / `ref_element_addr` / `load`|对 `b` 做同样的事|
|`apply %12(...)`|调 `print`。注意签名是 `@guaranteed`——**传参不 retain**​|
|`end_borrow` ×2|借用结束|

这里能看出一个很重要的设计：**函数参数默认是 `@guaranteed`，传对象不增加引用计数**。只有当你需要"存下来"（赋值给变量、放进集合、逃逸到闭包）时才需要 `@owned`，才会 retain。

这就是为什么 Swift 里"传参"比"存字段"便宜。

### ④ `destroy_value %5` —— b 出作用域

`destroy_value` 等价于 `strong_release`：

- 引用计数 2 → 1
- **不为 0，什么都不发生**，只是一次原子减法

### ⑤ `destroy_value %4` —— a 出作用域

- 引用计数 1 → 0
- **归零，触发销毁链**：

```
strong_release → 计数为 0
   ↓
Foo.deinit()              ← 你写的析构函数在这里跑
   ↓
释放 name 字段持有的 String
   ↓
dealloc_ref → swift_deallocObject → free()
```

**注意这一步发生在 `demo()` 函数体内，同步完成，没有任何停顿、没有扫描、没有 GC 线程参与。**​ 这就是 ARC「没有 Stop-The-World」的字面含义——所谓"回收"就是一次减法和一次 `free`。

---

## 四、`-O` 优化后长什么样

打开优化，编译器会做 **retain/release 消除**（ARC Optimizer）：

```
sil hidden @$s4main4demoyyF : $@convention(thin) () -> () {
bb0:
  %0 = ...
  %4 = apply %2(%1, %3) : ... -> @owned Foo
  %6 = begin_borrow %4 : $Foo
  ... 读 a.name ...
  ... 读 b.name（直接从 %4 读，%5 被合并掉了）...
  end_borrow %6 : $Foo
  destroy_value %4 : $Foo        ← 只剩这一次 release
  ...
}
```

`copy_value` **消失了**。因为编译器证明了：

1. `b` 的生命周期完全嵌套在 `a` 之内
2. `b` 没有逃逸（没被闭包捕获、没存进全局、没传给 `@escaping` 参数）
3. 因此 `b` 不需要独立持有那份引用

**这就是 ARC 性能的关键战场**：能不能在编译期证明"这个 retain 是多余的"。Swift 的所有权修饰符（`borrowing` / `consuming`）、`~Copyable` 类型，本质上都是在给编译器提供更多证据，让它多消掉几次原子操作。

---

## 五、如果你想看更"底层"的形态

|命令|产出|用途|
|---|---|---|
|`swiftc -emit-silgen`|SILGen 原始 SIL|看 `copy_value` / `destroy_value`|
|`swiftc -emit-sil`|规范化 SIL|看 `strong_retain` / `strong_release`|
|`swiftc -emit-ir`|LLVM IR|看 `call @swift_retain`、`llvm.atomicrmw`|
|`swiftc -emit-assembly`|汇编|看 `lock xaddl` / `ldaddal`|
|Godbolt (godbolt.org, 选 Swift)|汇编 + 高亮|最方便，能直观看到哪行源码对应哪条原子指令|

在 LLVM IR 里，`copy_value` 会落成：

```
%5 = call ptr @swift_retain(ptr returned %4)
...
call void @swift_release(ptr %5)
```

再到 arm64 汇编：

```
ldaddal x1, x1, [x0]    ; retain：原子加 1，返回旧值
...
ldaddal x1, x1, [x0]    ; release：原子加 -1
cbz     x1, .L_dealloc  ; 结果为 0 才跳去销毁
```

**看到没，就是 FAA。**

---

## 六、一个容易混淆的历史名词

你可能听过 **Bitcode**，那个确实是"字节码"——LLVM BitCode，`.bc` 文件。Apple 在 2015–2020 年间一度要求 App Store 上传 bitcode，让 Apple 后端重新编译适配新架构。但它**不是给运行时解释的**，而且 **2023 年 Xcode 14 起已正式废弃**。

所以今天：**Swift 从源码到机器码，全程没有字节码参与。SIL 只是编译器内部的一个 pass 而已。**

---

## 小结

|你的注释|SIL 指令|实际动作|
|---|---|---|
|引用计数 = 1|`alloc_ref` + `@owned`|堆分配，返回 +1 引用|
|`retain → 2`|`copy_value` / `strong_retain`|一次原子加（FAA）|
|`release → 1`|`destroy_value` / `strong_release`|一次原子减，非 0 直接返回|
|`release → 0 → dealloc`|同上，结果判 0|调 `deinit` → 释放字段 → `free()`|

整个过程**同步、就地、无扫描**。代价是每次 `let b = a` 都是一条 `LOCK XADD`，以及——**循环引用永远不会归零，必须靠 `weak` / `unowned` 手动断开**。这是 ARC 相比 tracing GC 唯一的、也是最致命的短板。