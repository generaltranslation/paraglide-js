---
"@inlang/paraglide-js": patch
---

`getTextDirection()` fallback now honors a locale's script subtag, so `ku-Latn` is left-to-right and `ku-Arab` is right-to-left. Right-to-left scripts such as Adlam, Garay, Mandaic, Rohingya and Yezidi are recognised, and `ckb` (Central Kurdish) is now treated as right-to-left.
