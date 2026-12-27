# Presentation diagrams

Sources for the slide diagrams (rendered to PNG by `tools/e2e/render-diagrams.mjs`). Not part of the report.

## Architecture

```mermaid
flowchart LR
  subgraph B["Browser (user's device)"]
    direction TB
    UI["React UI"] --> WC["Web Crypto<br/>encrypt, sign, verify"] --> K["Keys in memory only"]
  end
  subgraph S["FastAPI server"]
    direction TB
    L["Login + sessions"] --> P["Permissions<br/>one access service"] --> R["Rate limits"] --> A["Audit chain"]
  end
  subgraph ST["Storage"]
    direction TB
    DB[("SQLite<br/>accounts, wrapped keys,<br/>encrypted metadata")]
    D[("Disk<br/>ciphertext, random names")]
  end
  B <-- "ciphertext, signatures, wrapped keys, auth key<br/>never plaintext, never a decryption key" --> S
  S <--> ST
```

## User journey

```mermaid
flowchart LR
  subgraph F["Free, no account"]
    F1["Landing + Quick Share"]
    F2["Open a share link"]
    F3["Crypto Lab"]
  end
  subgraph U["Signed in"]
    U1["My Files + upload"]
    U2["Share with people / links"]
    U3["Approvals 2-of-3"]
    U4["Activity + Security Center"]
    U5["Privacy: export, delete"]
  end
  subgraph AD["Admin"]
    A1["Dashboard + users"]
    A2["Audit log + verify"]
    A3["Attack Lab"]
  end
  F1 --> S1(["Sign up: keys + recovery key + mandatory 2FA"]) --> U1
  U1 --> U2 --> U3
  U1 --> U4 --> U5
  U4 -. "admin role" .-> A1 --> A2 --> A3
```

## Key hierarchy

```mermaid
flowchart LR
  P["Password<br/>+ salt"] --> K{"PBKDF2<br/>+ HKDF"}
  K --> AK["Auth key"] --> AR[("Argon2id hash<br/>on server")]
  K --> KEK["KEK<br/>stays in browser"] --> PK["Private<br/>keys"] --> FK["File<br/>keys"] --> F["File<br/>AES-GCM"]
  R["Recovery key"] --> PK
  L["Link secret #"] --> FK
```

## Sharing a file key

```mermaid
flowchart LR
  FK["Alice's file key"] --> W{"Wrap with Bob's<br/>public key"}
  BP["Bob's public key<br/>fingerprint pinned"] --> W
  W --> WK[("Wrapped key<br/>on server")]
  WK --> U{"Bob unwraps with<br/>his private key"}
  U --> D["Decrypt +<br/>verify Alice's signature"]
```
