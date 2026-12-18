# Cartinha Userscripts (Memória + Corações Pro · Tudo em Um)

Userscript **100% passivo** para [cartinha.net](https://cartinha.net/) compatível com **Violentmonkey** (PC e Firefox no Android) e Tampermonkey.

Na **v3.0.0**, ele virou um script único ("tudo em um") que **substitui por completo** o antigo `CORACOES.txt`: não é mais necessário manter dois scripts instalados.

- **Jogo da Memória:** lembra todas as cartas já viradas, destaca pares prontos, marca com `FECHA PAR!` quando você vira uma metade, calcula os melhores pares e mostra `❤` / `📖` mesmo na carta fechada.
- **Separação por obra + personagem:** resolve colisões de homônimos (ex.: *Mew* de Pokémon vs *Mew* de VOCALOID).
- **Pacotes (`/pacotes`):** exibe `❤`, `📖`, `👥` e destaque `🔥 COBIÇADA` logo após você revelar cada carta (sem spoiler antes de virar) e avisa se houver carta cobiçada antes de você clicar em **"Girar de novo"**.
- **Todas as telas (cobertura universal):** Girar 3-por-1, Trocas (incluindo lados `+N` cartas), Contraproposta, Janela de Detalhes (com botão **"Quem quer"** piscando quando faltar dado exato com obra), Chat, Leilão, Feed e qualquer outra tela com `article.tcg-card` ou `.mini`.
- **Coleção & Catálogo incorporados:** botões **`♥ Analisar corações`** / **`♥ Analisar obra`** (rolagem 100% passiva, respeitando limites do site) e **`♥ Ordenar por corações`** com cartão completo de placeholder (preserva obra, nível, nome, `❤`, `📖` e `👥` sem deixar cartas "chapadas").
- **Radar Passivo de Telas (`🗺 Copiar mapa de telas`):** mapeia silenciosamente as rotas e estruturas de cartas onde você joga para facilitar novos suportes sob medida.
- **Sync bidirecional no GitHub (sem usar `git`):** baixa e **envia** sua base direto do navegador (inclusive no **Firefox Android**), com auto-merge que nunca sobrescreve leituras mais novas dos outros aparelhos.

---

## Instalação (1 único script)

1. Abra este link direto no navegador com o **Violentmonkey** instalado:
   - [Instalar cartinha-memoria-coracoes-pro.user.js](https://raw.githubusercontent.com/lycoTi/cartinha-userscripts/main/cartinha-memoria-coracoes-pro.user.js)
2. Confirme a instalação na tela do Violentmonkey.
3. **Se você tinha o script antigo `CORACOES.txt` instalado:** já pode desativar ou remover ele no painel do Violentmonkey (enquanto estiver ligado, o v3.0 oculta automaticamente os botões/selos duplicados dele).

> **No celular (Android):** instale o **Firefox** para Android, adicione a extensão **Violentmonkey** pelos complementos do Firefox e abra o link de instalação acima no próprio Firefox.

---

## Sincronização com 1 toque entre os 2 PCs e o celular (sem `git`)

A base compartilhada fica em [`data/demanda.json`](data/demanda.json).

### Para baixar (`↻ Baixar base do GitHub agora`)
Não precisa configurar token nenhum:
- Ao abrir o `cartinha.net`, o script sincroniza sozinho se a base local estiver vazia ou se já tiverem passado **6 horas** desde o último sync.
- Você também pode clicar em **`↻ Sync`** (no HUD da Memória) ou no menu do Violentmonkey → **`↻ Baixar base do GitHub agora`**.

### Para enviar suas novas leituras pro GitHub (`⬆ Enviar base pro GitHub`)
Funciona tanto no PC quanto no **Firefox Android**, usando um **Fine-Grained Token** restrito **somente** a este repositório:

1. Acesse [GitHub · New fine-grained personal access token](https://github.com/settings/personal-access-tokens/new):
   - **Token name:** ex. `cartinha-sync`
   - **Expiration:** escolha o prazo desejado (ex. 90 dias ou 1 ano)
   - **Repository access:** selecione **Only select repositories** → marque apenas **`lycoTi/cartinha-userscripts`**
   - **Permissions → Repository permissions → Contents:** marque **`Read and write`** (deixe todas as outras como *No access*)
   - Clique em **Generate token** e copie o token gerado.
2. Em cada dispositivo (PC trabalho, PC casa, Firefox Android), abra o `cartinha.net`, clique no ícone do Violentmonkey → **`🔑 Configurar token GitHub (PAT)`** e cole o token.
3. Pronto! Sempre que quiser publicar novas cartas coletadas (ou logo após rodar **`♥ Analisar corações`**), clique em **`⬆ Subir GitHub`** (na barra da Coleção/Catálogo, no botão **`⬆ Subir`** do HUD da Memória ou no menu **`⬆ Enviar base pro GitHub (auto-merge)`**):
   - O script baixa o `demanda.json` atual do GitHub, **mescla** mantendo sempre a leitura mais recente de cada carta entre todos os seus aparelhos e envia a versão unificada direto para `main`.

> **Segurança do token:** o PAT é salvo apenas no cofre isolado da extensão (`GM_setValue`), **nunca** vai para o `localStorage` do site e **nunca** é enviado para o repositório. Você pode removê-lo a qualquer momento pelo menu **`🗑 Remover token GitHub`**.

*(Se preferir usar arquivo + CLI no PC, o fluxo antigo com **`⬇ Exportar base (demanda.json)`** + `node tools/merge-demanda.mjs` continua disponível.)*

---

## Como usar o Radar de Telas

Se encontrar alguma tela do `cartinha.net` onde você queira um destaque especial além da cobertura automática:
1. Visite normalmente a tela desejada com o script ligado.
2. No menu do Violentmonkey, clique em **`🗺 Copiar mapa de telas descobertas`** (ou baixe o arquivo se o navegador bloquear o clipboard).
3. O JSON gerado traz apenas a estrutura de componentes e rotas genéricas (sem nomes de jogadores ou mensagens de chat).

---

## Regras do jogo e privacidade

- **100% passivo no `cartinha.net`:** o script nunca clica em botões/cartas do site nem faz chamadas extras para a API do jogo.
- A análise da Coleção/Obra apenas rola a página devagar, lê o que já apareceu na tela e para automaticamente se houver qualquer aviso de limite.
- As únicas conexões externas do script são com o próprio GitHub (`raw.githubusercontent.com` para leitura e `api.github.com` quando você aciona o envio).
