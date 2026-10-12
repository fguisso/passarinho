# Passarinho 🐦

Jogo web inspirado na mecânica do Tiny Wings - com arte, personagens, nome e
música 100% originais. Segure para mergulhar, solte para voar, e chegue o mais
longe que conseguir antes do pôr do sol.

## Como funciona

- **Um toque:** um toque curto mergulha de leve; segurar aumenta a força durante
  0,65 segundo, até o limite. Soltar conserva o embalo. Pausa e cancelamento do
  toque zeram a pressão. A física usa passos de 1/120 segundo.
- **Aprenda a voar:** o primeiro voo oferece um vale animado e uma tentativa
  guiada, sem gastar tempo ou alterar missões. É possível pular ou rever pelo
  botão "como jogar". Verde indica segurar; laranja indica soltar.
- **Trilha contínua:** flauta sintetizada com tema, respostas e pequeno solo,
  acompanhada por pads e plucks. A sequência continua entre os voos; pausa e
  mute silenciam a música sem reiniciar a composição.
- **Deslizada perfeita:** pousar suave numa descida. Três seguidas = **fever**
  (pontos em dobro).
- **Corrida contra o sol:** a noite encerra o jogo; alcançar uma ilha nova
  empurra o sol de volta.
- **Ninho:** complete trios de missões para aumentar o multiplicador.
- **O mundo muda todo dia:** terreno, cores e música são gerados a partir da
  data (seed diária).

## Rodar

```bash
npm install
npm run dev        # desenvolvimento
npm run build      # produção (dist/)
npm run preview    # serve o build
npm run icons      # regenera os ícones PNG do PWA
```

Para testar no celular na mesma rede: `npm run dev -- --host` e abra o IP
indicado. Instale como PWA pelo menu do navegador (funciona offline).

Atalhos de teste: `?fly` inicia o voo direto, `?select` abre a seleção de
personagem, `?tutorial` abre a demonstração, `?auto` liga um piloto automático (segura na descida, solta na
subida) e `?sim=45` simula 45s de jogo de uma vez, logando o estado no console.

**Modo construtor:** tecla `B` (ou `?build`) liga um overlay que numera ilhas
e montanhas (`m3 · y14`), marca as nuvens com sua altura e as poças com sua
largura, além de mostrar posição/velocidade do pássaro - útil para conferir
terreno, moedas e nuvens fora do lugar.

## Stack

Vite + TypeScript + three.js (um único renderer WebGL: mundo 2D com shader de
listras + pássaro 3D low-poly procedural) · música ambiente gerada em tempo
real com Web Audio (zero arquivos de áudio) · vite-plugin-pwa.


## Vim

O quinto personagem substitui Nandi mantendo o mesmo ID nos saves. É um
fantasma de gatinho inspirado na referência 2D, com olho V, olho I e boca M.
O corpo é um lençol aberto embaixo, com dobras e uma barra que ondula mais
durante o voo. Os traços do rosto têm volume, curvas suaves e pontas arredondadas. O olho I
faz uma piscada de 280 ms: vertical, ponto, horizontal, ponto e vertical.

As orelhas foram extraídas do `kitten+ghost.obj` fornecido, com ajustes na
posição e sombreamento interno. O restante do modelo foi construído em
`src/render/vim.ts`. Para regenerar as orelhas a partir do arquivo original:

```bash
python3 scripts/prepare-vim-ears.py /caminho/kitten+ghost.obj
node scripts/check-vim.mjs
```

## Zé

Sexto personagem, modelado a partir do `Rooster.gltf` fornecido. O tronco é
arredondado, o pescoço é encurtado, as patas são removidas e as asas recebem
pivôs de animação. A cabeça foi levemente ampliada e o corpo suavizado,
preservando o rosto, a crista, as penas e suas texturas originais. A região
antes ocupada pelas patas é fechada e recebe a plumagem do peito. A primeira variante de textura foi mantida em 2048 px,
comprimida como JPEG dentro do GLB.

- `public/models/ze/rooster-base.glb`: malha de origem preparada para o jogo.
- `src/render/rooster.ts`: deformação do corpo e animação das asas e da cauda.
- `artifacts/ze.glb`: modelo remodelado exportado na pose de descanso, sem animações.

Para conferir, abra `?select` e escolha Zé. O modelo também faz parte do cache
offline do PWA. O carregamento precisa terminar antes de iniciar a partida.

Verificação da geometria e nova exportação (Node 22.18+):

```bash
node scripts/check-rooster.mjs
node scripts/check-rooster.mjs --export
```

Para regenerar o asset de origem a partir da pasta fornecida (macOS, usa `sips`):

```bash
node scripts/prepare-rooster.mjs /caminho/para/Rooster
```

### Zé Pastel

Sétimo personagem, uma cópia do Zé com corpo e cauda turquesa, crista rosa,
detalhes rosa nas asas e pescoço e bico em creme. A paleta é aplicada apenas ao
material da variante, com contraste reduzido na plumagem. A textura compartilhada,
a geometria, as animações e o material do Zé original permanecem iguais.
A variante está disponível ao lado do Zé na seleção de personagens.

### Zé Fofo

Oitavo personagem, outra cópia com a paleta do Zé Pastel. A parte exposta da
cabeça é substituída por formas arredondadas na cabeça, crista, bico e barbela,
com dois olhos cartoon que piscam. A malha do corpo e as penas, incluindo
posições, normais de iluminação, UVs e animações, permanecem iguais à variante
Pastel. O Zé e o Zé Pastel continuam disponíveis sem essas alterações.

## Editor de percursos

Abra `/admin` e escolha **criar percurso**, ou acesse `/admin?editor`.
O editor de música também fica nesse menu, pelo botão **música** ou por
`/admin?music`. No GitHub Pages, use o prefixo do projeto: `/passarinho/admin/`.
Os dois botões ficam ocultos no menu público. Essa área não tem autenticação:
qualquer pessoa que conheça o endereço pode abri-la.
A primeira versão parte de três ilhas do mundo gerado do dia e inclui:

- Selecionar e arrastar topos e vales, ou inserir pontos com a ferramenta colina.
- Colocar, mover e remover sementes e nuvens; ajustar posição e altura no painel.
- Zoom com a roda do mouse, navegação arrastando o fundo e barra de posição.
- Desfazer/refazer, incluindo Ctrl+Z e Ctrl+Shift+Z.
- Um rascunho salvo localmente no navegador e exportação/importação JSON.
- Teste com a física e os personagens do jogo, sem registrar recordes ou missões.
- Retorno ao editor durante o teste, na pausa, ao chegar ao fim ou ao anoitecer.

As alterações são salvas pelo botão **salvar**. Sair para o menu mantém a
edição em memória; recarregar a página recupera o último rascunho salvo.
Para guardar vários percursos, exporte cada um em arquivo JSON.

O formato versionado fica em `src/game/level.ts`. O terreno personalizado é
finito e não gera novas ilhas durante o teste. As praias e os pontos abaixo
da água ficam protegidos na edição; o terreno mantém uma altura por posição
horizontal, compatível com a física existente.

```bash
node scripts/check-editor.mjs
npm run build
```

Verificação de pressão, tentativa guiada e sequência musical:

```bash
node scripts/check-flight.mjs
node scripts/check-music.mjs
node scripts/check-viewport.mjs
```
