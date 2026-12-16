// The LCD is drawn at its native pixel resolution.
export function landscape(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const ink = "#1d3021",
    paper = "#c4ed78",
    shade = "#87ba54";
  const rect = (x: number, y: number, w: number, h: number, color = ink) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const sprite = (x: number, y: number, rows: string[], scale = 1) => {
    rows.forEach((row, j) =>
      [...row].forEach((pixel, i) => {
        if (pixel !== ".")
          rect(
            x + i * scale,
            y + j * scale,
            scale,
            scale,
            pixel === "#" ? ink : pixel === "+" ? shade : paper,
          );
      }),
    );
  };
  const bunny = [
    ".....####..####.....",
    "....#----##----#....",
    "....#-++-##-++-#....",
    "....#-++-##-++-#....",
    "....#-++-##-++-#....",
    "....#----##----#....",
    "....############....",
    "...##++++++++++##...",
    "..##+##########+##..",
    "..###----------###..",
    ".###------------###.",
    "####---##----##-####",
    "#+##---##----##-##+#",
    "#+##------##----##+#",
    "####-----#--#---####",
    ".###++--------++###.",
    "...##++++++++++##...",
    "....############....",
    "..##---#------#-##..",
    ".#----#-------#---#.",
    ".#---#---------#--#.",
    "..###-----------##..",
    "...#-++-------++#...",
    "..#----#######---#..",
    "..######.....#####..",
  ];
  const puff = [
    "....####.....",
    "...#----##...",
    "..#-------#..",
    "##---------##",
    "#-----------#",
    "#############",
  ];
  const note = [
    "...####",
    "...####",
    "...#..#",
    "...#..#",
    "...#.##",
    ".###.##",
    "####...",
    "###....",
  ];
  const star = ["..#..", "..#..", "#####", "..#..", "..#.."];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let previous = -1;
  return (playing: boolean) => {
    const frame =
      playing && !reduce.matches ? Math.floor(performance.now() / 125) : 0;
    if (frame === previous) return;
    previous = frame;
    const hop = [0, 1, 3, 4, 4, 3, 1, 0][frame % 8];
    rect(0, 0, 192, 90, paper);
    for (const [x, y] of [
      [11, 17],
      [42, 6],
      [150, 14],
      [183, 31],
    ])
      sprite(x, y, puff, 2);
    for (const [x, y] of [
      [4, 6],
      [47, 34],
      [133, 10],
      [177, 4],
      [140, 37],
      [64, 12],
    ])
      sprite(x, y, star);
    for (let x = 0; x < 192; x++) {
      const h = Math.round(5 + 9 * Math.sin(x / 24) + 6 * Math.cos(x / 9));
      rect(x, 56 - h, 1, 30, shade);
      if (x % 4 === 0) rect(x, 58 - h, 1, 1, paper);
    }
    for (const [x, y] of [
      [-3, 55],
      [21, 49],
      [43, 61],
      [162, 53],
      [182, 46],
    ]) {
      for (let j = 0; j < 4; j++) {
        rect(x + 6 - 2 * j, y + j * 4, 4 + j * 4, 5);
        rect(x + 7 - 2 * j, y + j * 4 + 1, 2 + j * 4, 3, shade);
      }
      rect(x + 7, y + 16, 2, 9);
    }
    rect(0, 72, 192, 18, ink);
    rect(0, 74, 192, 16, shade);
    for (let i = 0; i < 192; i += 8) {
      rect(i, 74, 4, 2, paper);
      rect(i + 4, 76, 4, 2, ink);
      if (i % 24 === 0) rect(i + 3, 83, 4, 2, ink);
      if (i % 32 === 0) rect(i + 11, 87, 3, 2, paper);
    }
    for (const x of [8, 38, 65, 121, 149, 181])
      sprite(x, 67, ["#...#", ".#.#.", "..#..", "..#..", "..#.."]);
    rect(77, 73, 38, 2);
    sprite(76, 22 - hop, bunny, 2);
    sprite(55, 21 + hop, note, 2);
    sprite(124, 29 - hop, note, 2);
  };
}
