# Presentation diagrams

Sources for the simplified diagrams used on the slides (rendered to PNG by `tools/e2e/render-diagrams.mjs`). Not part of the report.

## Architecture

```mermaid
flowchart LR
  subgraph B[Browser]
    UI[React UI] --> C[Web Crypto<br/>AES-GCM RSA-OAEP ECDSA]
    C --> V[Keys in memory only]
  end
  subgraph S[FastAPI server]
    A[Access service] --> AU[Audit chain]
    A --> ST[Storage]
  end
  B -- ciphertext + wrapped keys --> S
  ST --> DB[(SQLite metadata)]
  ST --> BL[(Encrypted blobs)]
```

## Key hierarchy

```mermaid
flowchart TD
  P[Password] --> K[PBKDF2 600k]
  K --> H{HKDF}
  H --> AK[Auth key<br/>sent to server]
  H --> KEK[KEK<br/>never leaves browser]
  AK --> AR[Argon2id hash on server]
  KEK --> PK[Private keys + vault key]
  PK --> FK[File keys<br/>RSA-OAEP wrapped]
  FK --> F[File content<br/>AES-256-GCM]
  R[Recovery key] --> RK[Recovery KEK] --> PK
  L[Link secret in URL fragment] --> LK[Link key] --> FK
```

## Upload and share

```mermaid
sequenceDiagram
  participant A as Alice browser
  participant S as Server
  participant B as Bob browser
  A->>A: new file key, AES-GCM encrypt content and name
  A->>A: sign manifest with ECDSA
  A->>S: ciphertext, signature, key wrapped for Alice
  S->>S: verify signature, store blob
  A->>S: key wrapped with Bob's public key
  B->>S: download ciphertext and wrapped key
  B->>B: unwrap, verify signature, decrypt
```
