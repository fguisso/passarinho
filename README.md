# Passarinho 🐦

Jogo web inspirado na mecânica do Tiny Wings — com arte, personagens, nome e
música 100% originais. Segure para mergulhar, solte para voar, e chegue o mais
longe que conseguir antes do pôr do sol.

## Como funciona

- **Um toque:** segurar fecha as asas (acelera nas descidas); soltar plana.
  Case o mergulho com a descida da colina para ser lançado do topo seguinte.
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
personagem, `?auto` liga um piloto automático (segura na descida, solta na
subida) e `?sim=45` simula 45s de jogo de uma vez, logando o estado no console.

**Modo construtor:** tecla `B` (ou `?build`) liga um overlay que numera ilhas
e montanhas (`m3 · y14`), marca as nuvens com sua altura e as poças com sua
largura, além de mostrar posição/velocidade do pássaro — útil para conferir
terreno, moedas e nuvens fora do lugar.

## Stack

Vite + TypeScript + three.js (um único renderer WebGL: mundo 2D com shader de
listras + pássaro 3D low-poly procedural) · música ambiente gerada em tempo
real com Web Audio (zero arquivos de áudio) · vite-plugin-pwa.
