---
creatime: 2026-12-23 18:45:51
tags: []
bklink:
  - "[[auth-logic]]"
---

# JWT 的原理

## 一句话结论

JWT（JSON Web Token）本身是一段**自带内容的凭证**：服务端把声明（谁、什么权限、什么时候过期）写成 JSON，再用密钥对它做一次**数字签名**，得到一个 `Header.Payload.Signature` 三段式的字符串。客户端原样持有、每次请求带上；服务端拿到后**验签**——只要签名对得上，就能相信这段内容确实是自己签发的、且中途没被改过。所以 JWT 不靠「服务端存一份会话」来识别身份，靠的是**签名带来的完整性与来源认证**。

它默认**不加密**：Payload 只是 Base64URL 编码，任何人都能解开看。需要机密性时另有 JWE，那是另一套东西。

---

## 1. 结构：三段 Base64URL

一个典型的 JWT 长这样：

```
eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.
eyJzdWIiOiIxMjM0NTY3ODkiLCJleHAiOjE3MDAwMDAwMDAsImlzcyI6Imh0dHBzOi8vaWRwLmV4YW1wbGUuY29tIn0.
<c3lnbmF0dXJl>
```

按 `.` 切成三段，每段都是 Base64URL（字母表是 `A-Z a-z 0-9 - _`，去掉 `+ / =`，适合作 URL / Header 传输）：

### 1.1 Header（头）

```json
{ "alg": "RS256", "typ": "JWT", "kid": "2026-12-key-1" }
```

- `alg`：签名算法，验签方必须按它（且**只按白名单里允许的值**）来验。
- `typ`：类型，几乎总是 `JWT`。
- `kid`：密钥编号，用于密钥轮转时告诉验签方「去拿哪把公钥」。这个字段在多密钥并存时非常关键。

### 1.2 Payload（载荷 / Claims）

```json
{
  "sub": "user_123",
  "iss": "https://idp.example.com",
  "aud": "https://app.example.com",
  "exp": 1700000000,
  "iat": 1699996400,
  "jti": "a1b2c3d4",
  "scope": "read:orders write:orders"
}
```

标准声明（Registered Claims）：

| 字段 | 含义 | 校验要点 |
|---|---|---|
| `iss` | 签发者 | 必须等于预期的 issuer |
| `sub` | 主体（用户标识） | 用于定位用户 |
| `aud` | 接收方 | 必须包含本服务，否则 token 可能被拿到别的服务重放 |
| `exp` | 过期时间（秒级 Unix 时间戳） | 必须校验，且留少量时钟偏差（如 60s） |
| `nbf` | 生效时间 | 当前时间早于它则拒绝 |
| `iat` | 签发时间 | 可用于判断 token 年龄 |
| `jti` | 唯一 ID | 配合黑名单做主动吊销 / 防重放 |

其余是自定义声明。**Payload 是公开可读的**，所以绝不能放密码、身份证号、完整手机号这类敏感信息；需要放也要先想清楚「拿到 token 的人就能看到」。

### 1.3 Signature（签名）

签名覆盖的范围是 **`base64url(header) + "." + base64url(payload)`** 这一整段字节串，不是只签 payload。这样 Header 里的 `alg`、`kid` 也被绑定进签名，攻击者改算法或换密钥都会导致验签失败。

以 HS256 为例（HMAC-SHA256，对称密钥）：

```
signature = Base64URL( HMAC-SHA256( secret, header_b64 + "." + payload_b64 ) )
```

以 RS256 为例（RSA PKCS#1 v1.5 + SHA-256，非对称）：

```
signature = Base64URL( RSA-Sign( private_key, SHA256( header_b64 + "." + payload_b64 ) ) )
```

验签方用对应的公钥做 RSA-Verify。ES256（ECDSA P-256）与 EdDSA（Ed25519）同理，只是签名算法不同。

---

## 2. 为什么签名能同时保证「完整性」和「来源认证」

数字签名的三个性质正好对应需求：

1. **完整性**：签名是对整段 `header.payload` 的摘要做的。Payload 改一个比特，摘要就变，签名对不上。攻击者想改 `sub` 冒充别人，就必须重新签；没有私钥（或对称密钥）签不出来。
2. **来源认证**：只有持有签名密钥的一方才能产出合法签名。非对称场景下私钥只在 IdP 手里，应用只需公钥验签——应用被攻破也拿不到签发能力，还能多应用共享同一套验签公钥。
3. **不可否认（在非对称场景）**：签名只能由私钥持有者产生，事后可以证明是它签的（对称 HMAC 做不到这一点，因为双方都能签）。

注意这里**没有加密**：签名只防篡改，不防偷看。JWT 里的信息对任何拿到 token 的人都是明文（Base64URL 不是加密）。

---

## 3. 验签流程（服务端拿到一个 JWT 做什么）

```
1. 按 "." 切成 3 段，段数不对直接拒绝
2. 解析 header（Base64URL 解码 + JSON），取 alg、kid
3. alg 必须在自己允许的白名单里，且与配置一致（拒绝 none / 拒绝把 RS256 降级成 HS256）
4. 根据 kid 取出对应公钥（或对称密钥）
5. 对 "header_b64.payload_b64" 重新计算签名并比对（常量时间比较）
6. 验声明：exp 未过期、nbf 已生效、iss 匹配、aud 包含本服务
7. 全部通过 -> 信任 payload 中的 sub / scope，进入授权判断
```

任何一步失败都必须拒绝。实践中**只验签不验声明**（忘了 `exp`、`aud`）是最常见的安全漏洞。

---

## 4. 常见算法与选型

| 算法 | 类型 | 密钥 | 适用场景 |
|---|---|---|---|
| HS256 / HS384 / HS512 | HMAC + SHA-2 | 对称，签发与验签共享同一密钥 | 单一服务自签自验；多服务共享密钥时风险大（任一方泄漏都能伪造） |
| RS256 / RS384 / RS512 | RSA PKCS#1 v1.5 | 非对称，私钥签、公钥验 | 最常见：IdP 签、多应用用 JWKS 公钥验（OIDC 默认） |
| PS256 / PS384 / PS512 | RSA-PSS | 非对称 | 比 PKCS#1 v1.5 更现代的填充，新系统可优先 |
| ES256 / ES384 | ECDSA（P-256/P-384） | 非对称 | 签名短、性能好；注意 ECDSA 签名 malleability 与 nonce 复用问题（库会处理） |
| EdDSA（Ed25519） | Ed25519 | 非对称 | 更快更短、天然抗误用，新系统推荐 |
| `none` | 不签名 | 无 | **生产环境必须拒绝**，只作为测试/占位 |

选型结论：**跨服务、多应用统一登录优先非对称（RS256/ES256/EdDSA）+ JWKS 公钥端点**；单进程内部签发可考虑 HS256，但要当成「最高权限密钥」保管。

---

## 5. JWT ≠ 加密：机密性要另走 JWE

JWS（上面讲的签名结构）保证完整性和来源；JWE（JSON Web Encryption）保证机密性，结构是 **5 段**：

```
Header.EncryptedKey.IV.Ciphertext.AuthTag
```

它用 `alg` 表示密钥加密方式（如 `RSA-OAEP`、`ECDH-ES`、`dir`），用 `enc` 表示内容加密算法（如 `A256GCM`）。JWE 可以单独用，也可以和 JWS 嵌套（先签后加密或先加密后签）。但绝大多数鉴权场景用的 JWT 都是 JWS，因为 token 里本就不该放秘密。

---

## 6. 和 Session / Cookie 的取舍

| 维度 | JWT（无状态） | Session（有状态） |
|---|---|---|
| 服务端存储 | 不需要（验签即可） | 需要存 session（内存 / Redis / DB） |
| 水平扩展 | 天然多实例可用，只需分发公钥 | 需共享存储或粘性会话 |
| 主动吊销 | 难：签发即有效到 `exp`；只能靠短过期 + 黑名单（jti） / 版本号 | 容易：删 session 即下线 |
| 体积 | 较大（几十字节到几 KB），每请求都带 | 只带一个 session id |
| 内容更新 | 改权限要重新签发；旧 token 仍带旧权限直到过期 | 改存储即可立即生效 |
| 跨域 / 跨应用 | 适合作为 Bearer token 在服务间传递 | 依赖 Cookie 域与 SameSite 策略 |

所以更准确的实践是**混合**：用 JWT 做**短生命周期的访问令牌**（如 5–15 分钟）+ 长生命周期的**刷新令牌**（存服务端、可吊销、轮转）。这样既保留无状态校验的扩展性，又通过短过期 + 刷新机制把吊销窗口压到可接受范围。

---

## 7. 常见攻击面与防御（对应「边界与取舍」）

- **`alg: none` 攻击**：库不校验算法就会接受无签名 token。→ 服务端固定允许的算法白名单，不信任 header 里的 `alg` 去决定用对称还是非对称。
- **算法混淆（RS256 → HS256）**：把 header 改成 HS256，诱导服务端拿 RSA **公钥**当 HMAC 密钥验签。→ 按 `alg` 严格分支，绝不用同一份密钥材料跨算法；验证 `alg` 与预期一致。
- **签名后 payload 未校验声明**：忘了 `exp`/`aud`/`iss`，导致过期 token 或被别的服务使用的 token 被接受。→ 所有声明逐一校验。
- **敏感信息明文**：payload 可解码。→ 不放秘密；不放完整 PII。
- **无法主动吊销**：token 泄漏后有效期内一直可用。→ 短过期 + refresh token 轮转 + 关键操作查 `jti` 黑名单 / 会话版本号。
- **密钥泄漏 / 轮转**：单一静态密钥一旦泄漏全盘沦陷。→ 用 `kid` + JWKS 支持多密钥并存与平滑轮转（见 [[auth-logic]] 里的密钥轮转章节）。
- **JWT 放 localStorage 被 XSS 偷**：→ 优先放 `HttpOnly; Secure; SameSite` Cookie；若必须用 Header + localStorage，则要严格控制 XSS。
- **重放**：token 本身可被重放。→ 传输必须 HTTPS；高敏感操作加一次性 nonce / 短窗 `jti` 去重。

---

## 8. 一个小例子：HS256 手动算一遍

```js
const crypto = require("crypto");
const b64u = (s) => Buffer.from(s).toString("base64url");

const header  = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
const payload = b64u(JSON.stringify({ sub: "user_123", exp: 1700000000 }));
const signingInput = `${header}.${payload}`;

const sig = crypto
  .createHmac("sha256", "super-secret")
  .update(signingInput)
  .digest("base64url");

const jwt = `${signingInput}.${sig}`;
```

验签端重新算一遍 `HMAC(secret, header + "." + payload)` 并与第三段比对，一致即通过；再把 payload 解出来看 `exp` 是否过期。

---

## 9. 一句话记住边界

JWT 解决的是「**我这串内容有没有被改、是不是你签的**」，不是「**别人能不能看到**」，也不是「**你怎么提前作废它**」。把机密性交给 JWE/传输加密，把吊销交给短过期 + 刷新令牌机制，把密钥交给 `kid` + JWKS 轮转——这三件事想清楚，JWT 才算用对。
