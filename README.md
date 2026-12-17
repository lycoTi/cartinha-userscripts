# Cartinha Userscripts (Memória + Corações Pro)

Userscript **100% passivo** para [cartinha.net](https://cartinha.net/) compatível com **Violentmonkey** (PC e Firefox no Android) e Tampermonkey.

Ele não clica em nada e não faz chamadas para a API do jogo: apenas lê o que já está renderizado na tela, lembra as cartas viradas no Jogo da Memória, separa a demanda (`❤` personagem · `📖` obra · `👥` donos) por **obra + personagem** (resolvendo colisões de homônimos como *Mew* de Pokémon vs *Mew* de VOCALOID) e sincroniza sua base entre seus dispositivos pelo GitHub.

---

## Instalação (Violentmonkey no PC e Firefox Android)

1. Abra este link direto no navegador com o **Violentmonkey** instalado:
   - [Instalar cartinha-memoria-coracoes-pro.user.js](https://raw.githubusercontent.com/lycoTi/cartinha-userscripts/main/cartinha-memoria-coracoes-pro.user.js)
2. Confirme a instalação na tela do Violentmonkey.
3. O script já vem com `@downloadURL` e `@updateURL` configurados: atualizações enviadas para o GitHub chegam automaticamente.

> **No celular (Android):** instale o **Firefox** para Android, adicione a extensão **Violentmonkey** pelos complementos do Firefox e abra o link de instalação acima no próprio Firefox.

---

## Sincronização da base entre os 2 PCs e o celular

A base compartilhada fica em [`data/demanda.json`](data/demanda.json).

- **Para baixar no PC de casa ou no celular (sem baixar arquivo manualmente):**
  - Ao abrir o `cartinha.net`, o script sincroniza automaticamente com `data/demanda.json` do GitHub sempre que a base local estiver vazia ou tiver passado **6 horas** desde a última sincronização.
  - Também é possível forçar na hora pelo menu do ícone do Violentmonkey: **`↻ Sincronizar base do GitHub agora`** (ou botão **`↻ Sync`** no HUD do Jogo da Memória).
  - *Importante:* para a sincronização automática funcionar no celular e nos 2 PCs sem login/token, mantenha este repositório como **público**.

- **Para enviar novas cartas coletadas do navegador para o repositório:**
  1. No `cartinha.net`, clique no ícone do Violentmonkey → **`⬇ Exportar base (demanda.json)`** (ou no botão **`⬇ Base`** no HUD da Memória).
  2. No seu PC com o repositório clonado, mescle o arquivo baixado na base versionada sem perder registros mais novos:
     ```powershell
     node tools/merge-demanda.mjs "$env:USERPROFILE\Downloads\demanda.json"
     ```
  3. Faça commit e push:
     ```powershell
     git add data/demanda.json
     git commit -m "chore: atualizar base de demanda das cartas"
     git push
     ```
  4. Na próxima vez que você abrir o `cartinha.net` no outro PC ou no Firefox Android (ou clicar em `↻ Sync`), a base nova é mesclada sozinha.

### Privacidade e regras do jogo
- `data/demanda.json` armazena apenas chaves de `obra|personagem`, contadores públicos de `❤`, `📖`, `👥` e timestamp da leitura — **nenhum** dado pessoal, cookie ou token é salvo.
- A única requisição externa do userscript é a leitura de `https://raw.githubusercontent.com/...` para buscar o seu `demanda.json`. Nenhuma automação ou requisição extra é feita contra `cartinha.net`.

---

## Sobre a aparência das cartas na Coleção (`CORACOES.txt`)

Se na **Coleção** ou no **Catálogo** algumas cartas aparecerem "chapadas" (só com a foto, nome embaixo e `❤ N` rosa no topo, escondendo moldura de nível, logo da obra, `📖` e `👥`), isso **não** vem deste script: é o efeito da miniatura `.tm-cc-foto` criada pelo script auxiliar `CORACOES.txt` quando o botão **`♥ Ordenar por corações`** está ativado e o site virtualiza as cartas fora da posição original.

- Desligar **`♥ Ordenar por corações`** (ou usar a ordenação nativa do próprio `cartinha.net`) devolve imediatamente as molduras completas de todas as cartas.
- Na **v2.1** deste script, todos os nossos próprios selos (`Memória`, `Girar 3-por-1`, `Trocas/Contraproposta`, `Detalhes` e `Chat`) foram posicionados fora da arte ou no vão livre entre ícone da obra e nível para nunca esconder informações da carta.
