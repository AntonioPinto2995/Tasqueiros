# Os Tasqueiros (app web instalável)

App do grupo para iPhone e Android, sem lojas de aplicações e sem custos: jantares com presenças, votações e mapa das tascas.
É um site (PWA) que cada pessoa instala no ecrã inicial e que depois abre como uma app normal, em ecrã inteiro.

Tecnologia: HTML, CSS e JavaScript simples (sem build), Supabase para contas e dados, Leaflet e OpenStreetMap para o mapa, GitHub Pages para alojar.

## 1. Base de dados (Supabase, plano grátis)

1. Cria um projeto em https://supabase.com.
2. Em **Authentication > Sign In / Providers > Email**, desliga **Confirm email**.
3. Em **SQL Editor**, cola e corre `supabase/schema.sql` (ficheiro completo).
4. Em **Project Settings > API**, copia o `Project URL`, a `anon key` e a `service_role key`.
5. Põe o URL e a anon key em `config.js`.

## 2. Primeiro admin

No teu computador, dentro desta pasta:

```bash
npm install @supabase/supabase-js
SUPABASE_URL=https://xxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=xxx node supabase/create-admin.mjs
```

Cria o utilizador `Antonio.Pinto` com a palavra-passe `Antonio#2995` e permissões de admin. Muda a palavra-passe depois.
A service role key nunca vai para o site.

## 3. Publicar de graça (GitHub Pages)

1. Cria um repositório no GitHub (por exemplo `tasqueiros`) e envia esta pasta para lá.
2. Em **Settings > Pages**, escolhe **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Passado um minuto, a app fica em `https://<o-teu-utilizador>.github.io/tasqueiros/`.
4. Em **Settings > Secrets and variables > Actions**, cria `SUPABASE_URL` e `SUPABASE_ANON_KEY`. Isto liga a tarefa
   `.github/workflows/keepalive.yml`, que contacta a base de dados a cada 3 dias para o Supabase não pausar o projeto.

Alternativas igualmente gratuitas: Netlify ou Cloudflare Pages (arrastar a pasta para o site deles).

## 4. Instalar no telemóvel

- **iPhone:** abrir o link no **Safari**, tocar em Partilhar e depois em **Adicionar ao ecrã principal**.
- **Android:** abrir no **Chrome**, menu ⋮ e **Instalar aplicação** (ou Adicionar ao ecrã principal).

No separador **Grupo** aparece esta ajuda enquanto a app não estiver instalada.

## Convites

- Não há registo público. Um admin vai a **Grupo > Gerar e partilhar link de convite** e envia o link (WhatsApp, etc.).
- Cada link pode ser usado por **várias pessoas durante 7 dias**. O admin vê quantas pessoas entraram por cada link e pode cancelá-lo antes.
- A validação é feita na base de dados: sem convite válido a conta não é criada, mesmo por fora da app.
- No iPhone, o link abre no Safari: a pessoa cria a conta, adiciona ao ecrã principal e entra uma vez na app instalada
  (o iOS guarda a sessão da app instalada à parte da do Safari).

## Permissões

- Cada membro marca a sua presença; admins podem marcar a de qualquer pessoa.
- Jantares e votações podem ser editados ou apagados por quem os criou ou por um admin.
- Um voto por pessoa e por votação; tocar noutra opção muda o voto, tocar na mesma retira-o.
- Admins podem tornar outros membros admin ou retirar esse acesso.

## Atualizar a app

Depois de alterares ficheiros, muda `CACHE = 'tasqueiros-v1'` para `v2` em `sw.js` para os telemóveis apanharem a versão nova.

## Custos

Tudo gratuito: Supabase (plano grátis, com a tarefa anti-pausa), GitHub Pages, OpenStreetMap. Não há conta Apple nem Google Play.
