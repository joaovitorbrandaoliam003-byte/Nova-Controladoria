# Balanço de Obra — Controladoria Financeira

Sistema de controladoria financeira para obras com gestão de **Valor Global do Contrato**, **Valor Previsto** (orçamento base + lançamentos previstos) e **Valor Gasto** (custos realizados), além de medições/receitas, Curva S, centros de custo, relatórios gerenciais e exportação CSV.

## Executar localmente

```bash
npm install
cp .env.example .env
npm run dev
```

Acesse `http://localhost:3000`.

### Scripts úteis

- `npm run dev` — servidor de desenvolvimento (Express + Vite na porta 3000)
- `npm run build` — build de produção do frontend em `dist/`
- `npm run lint` — verificação de tipos TypeScript (`tsc --noEmit`)
- `npm test` — executa os testes unitários financeiros

---

## Subir no Git

O repositório já está configurado com `.gitignore` para evitar envio de `node_modules/`, `dist/`, `.env*`, `.vercel/`, arquivos temporários e bancos locais.

```bash
git init
git add .
git commit -m "chore: prepara projeto para Git e Vercel"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
git push -u origin main
```

---

## Publicar na Vercel

O projeto já possui `vercel.json` (build em `dist/` + rewrites SPA e API) e função serverless em `api/index.ts`.

1. Importe o repositório no painel da **Vercel** (`Add New → Project`).
2. Mantenha os comandos padrão detectados pelo `vercel.json`:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Em **Environment Variables** na Vercel, configure:

| Variável | Obrigatória? | Onde encontrar |
| --- | --- | --- |
| `SUPABASE_URL` | Recomendada (produção) | Supabase → **Project Settings → Data API** (*Project URL*) |
| `SUPABASE_ANON_KEY` | Recomendada (produção) | Supabase → **Project Settings → API Keys** (*Publishable* ou *anon public*) |
| `AUTH_SESSION_SECRET` | Opcional (se usar modo local) | Qualquer chave aleatória longa gerada por você |

> **Importante:** Nunca use a *Secret key* (`service_role`) do Supabase. Se quiser persistência definitiva na Vercel (em vez de armazenamento temporário em memória/`/tmp`), execute também o script `supabase/setup_completo.sql` no **SQL Editor** do seu projeto Supabase e faça o **Redeploy** na Vercel.
