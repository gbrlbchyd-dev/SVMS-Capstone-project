# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is enabled on this template. See [this documentation](https://react.dev/learn/react-compiler) for more information.

Note: This will impact Vite dev & build performances.

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

## Administrator security setup

- A fresh database starts without demo administrator accounts. The first administrator must be enrolled with an authenticator before using the system. Existing account and application data are retained; legacy accounts are prompted to enroll on their next successful password login.
- The first-run setup is available only to a loopback client. For remote deployment, configure `SVMS_BOOTSTRAP_SECRET` on the server and send it as the `x-bootstrap-secret` header on requests to `/api/auth/bootstrap/start` and `/api/auth/bootstrap`. The current setup screen is intended for loopback setup; remote administrators must call these API endpoints directly. With PowerShell, keep the returned session cookie for the recovery-key confirmation:

  ```powershell
  $baseUrl = "https://your-server"
  $headers = @{ "x-bootstrap-secret" = "your-bootstrap-secret" }
  $webSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $setup = Invoke-RestMethod -Method Post -Uri "$baseUrl/api/auth/bootstrap/start" -Headers $headers -WebSession $webSession
  # Add $setup.secret to Google Authenticator and use its current code below.
  $body = @{
    fullName = "Administrator Name"
    username = "admin"
    email = "admin@example.com"
    password = "replace-with-an-8-character-or-longer-password"
    secret = $setup.secret
    code = "123456"
  } | ConvertTo-Json
  $result = Invoke-RestMethod -Method Post -Uri "$baseUrl/api/auth/bootstrap" -Headers $headers -WebSession $webSession -ContentType "application/json" -Body $body
  $result.recoveryCodes
  Invoke-RestMethod -Method Post -Uri "$baseUrl/api/auth/recovery/ack" -WebSession $webSession
  ```

  Replace all example values, save the five returned recovery keys securely, and remove `SVMS_BOOTSTRAP_SECRET` after setup. Do not share the setup secret, authenticator key, password, or recovery keys.
- Administrator accounts require passwords of at least 8 characters. The initial Super Admin has no department assignment and can optionally enroll an Associate Super Admin during first-time setup. New Sub Admin accounts must enroll and verify their authenticator during User Management setup before the account is created. Transferred Sub Admin accounts must enroll a new authenticator at first sign-in; legacy accounts without 2FA are prompted to enroll.
- Five recovery keys are displayed once at enrollment. New keys are 20 characters grouped into five short blocks; each key is single-use and is replaced after use. Previously issued keys remain valid until used. Store keys securely outside the application.
- If an administrator forgets their password, select **Forgot password? Use a recovery key** on the sign-in screen. Enter the account username or email, an unused recovery key, and a new password (at least 8 characters). The used key is replaced and shown once; save it before returning to sign in. Password recovery keeps authenticator enrollment enabled and signs out that account's existing sessions.
- The primary Super Admin can revoke or restore an Associate Super Admin's access from User Management. Revocation immediately blocks new sign-ins, ends active sessions, and retains the account and its records; the primary Super Admin can restore access later.
- For counselor succession, the primary Super Admin can transfer a department's existing Sub Admin account to the incoming counselor. This preserves the department account and its records, updates the successor's identity and initial password, and immediately revokes the previous counselor's sessions, authenticator, and recovery keys. The successor must enroll a new authenticator at first sign-in.
- Passwords are stored as scrypt hashes, and authenticated API sessions use an HttpOnly cookie. Set `CLIENT_ORIGIN` to the deployed frontend origin when frontend and API use different origins.

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
