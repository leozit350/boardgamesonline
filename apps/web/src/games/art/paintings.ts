// The 24 paintings of Art. All are public domain (CC0 images from the museums' open-access programmes),
// painted 1927 or earlier by artists who died in 1954 or earlier. Images live in public/art/<file>.jpg (1000 px)
// and public/art/<file>-t.jpg (360 px thumbnail). A painting's value comes from its value card, never from the picture.

export interface Painting {
  id: number;
  file: string;
  title: string;
  artist: string;
  date: string;
  lived: string;
  museum: string;
  url: string;
  /** width / height */
  aspect: number;
}

export const PAINTINGS: Painting[] = [
  {"id": 0, "file": "p01", "title": "Improvisation No. 30 (Cannons)", "artist": "Vasily Kandinsky", "date": "1913", "lived": "1866–1944", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/8991", "aspect": 0.996},
  {"id": 1, "file": "p02", "title": "Houses at Murnau", "artist": "Vasily Kandinsky", "date": "1909", "lived": "1866–1944", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/129849", "aspect": 1.297},
  {"id": 2, "file": "p03", "title": "Love of Winter", "artist": "George Bellows", "date": "1914", "lived": "1882–1925", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/109780", "aspect": 1.26},
  {"id": 3, "file": "p04", "title": "Lozenge Composition with Yellow, Black, Blue, Red, and Gray", "artist": "Piet Mondrian", "date": "1921", "lived": "1872–1944", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/109819", "aspect": 1.0},
  {"id": 4, "file": "p05", "title": "Jacques and Berthe Lipchitz", "artist": "Amedeo Modigliani", "date": "1916", "lived": "1884–1920", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/27987", "aspect": 0.667},
  {"id": 5, "file": "p06", "title": "The Bewitched Mill", "artist": "Franz Marc", "date": "1913", "lived": "1880–1916", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/9021", "aspect": 0.691},
  {"id": 6, "file": "p07", "title": "Woman before an Aquarium", "artist": "Henri Matisse", "date": "1921–23", "lived": "1869–1954", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/27984", "aspect": 1.252},
  {"id": 7, "file": "p08", "title": "Apples", "artist": "Henri Matisse", "date": "1916", "lived": "1869–1954", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/64001", "aspect": 0.748},
  {"id": 8, "file": "p09", "title": "The Girl by the Window", "artist": "Edvard Munch", "date": "1893", "lived": "1863–1944", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/154235", "aspect": 0.677},
  {"id": 9, "file": "p10", "title": "Mahana no atua (Day of the God)", "artist": "Paul Gauguin", "date": "1894", "lived": "1848–1903", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/27943", "aspect": 1.34},
  {"id": 10, "file": "p11", "title": "Arlésiennes (Mistral)", "artist": "Paul Gauguin", "date": "1888", "lived": "1848–1903", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/19339", "aspect": 1.265},
  {"id": 11, "file": "p12", "title": "Les Andelys, Côte d'Aval", "artist": "Paul Signac", "date": "1886", "lived": "1863–1935", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/122130", "aspect": 1.53},
  {"id": 12, "file": "p13", "title": "The Poet's Garden", "artist": "Vincent van Gogh", "date": "1888", "lived": "1853–1890", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/14586", "aspect": 1.268},
  {"id": 13, "file": "p14", "title": "Water Lily Pond", "artist": "Claude Monet", "date": "1900", "lived": "1840–1926", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/87088", "aspect": 1.125},
  {"id": 14, "file": "p15", "title": "Stacks of Wheat (End of Summer)", "artist": "Claude Monet", "date": "1890–91", "lived": "1840–1926", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/64818", "aspect": 1.693},
  {"id": 15, "file": "p16", "title": "The Vase of Tulips", "artist": "Paul Cézanne", "date": "c. 1890", "lived": "1839–1906", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/14561", "aspect": 0.705},
  {"id": 16, "file": "p17", "title": "Movement No. 10", "artist": "Marsden Hartley", "date": "1917", "lived": "1877–1943", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/90207", "aspect": 1.254},
  {"id": 17, "file": "p18", "title": "The Last of New England—The Beginning of New Mexico", "artist": "Marsden Hartley", "date": "1918–19", "lived": "1877–1943", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/65925", "aspect": 1.245},
  {"id": 18, "file": "p19", "title": "Landscape: Window Overlooking the Woods", "artist": "Édouard Vuillard", "date": "1899", "lived": "1868–1940", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/109926", "aspect": 1.56},
  {"id": 19, "file": "p20", "title": "Moulin de la Galette", "artist": "Henri de Toulouse-Lautrec", "date": "1889", "lived": "1864–1901", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/14664", "aspect": 1.136},
  {"id": 20, "file": "p21", "title": "Oil Sketch for \"A Sunday on La Grande Jatte — 1884\"", "artist": "Georges Seurat", "date": "1884", "lived": "1859–1891", "museum": "Art Institute of Chicago", "url": "https://www.artic.edu/artworks/61616", "aspect": 1.632},
  {"id": 21, "file": "p22", "title": "Fight Between a Tiger and a Buffalo", "artist": "Henri Rousseau", "date": "1908", "lived": "1844–1910", "museum": "Cleveland Museum of Art", "url": "https://clevelandart.org/art/1949.186", "aspect": 1.117},
  {"id": 22, "file": "p23", "title": "Wrestlers in a Circus", "artist": "Ernst Ludwig Kirchner", "date": "1909", "lived": "1880–1938", "museum": "Cleveland Museum of Art", "url": "https://clevelandart.org/art/1966.49", "aspect": 1.172},
  {"id": 23, "file": "p24", "title": "Composition with Red, Yellow, and Blue", "artist": "Piet Mondrian", "date": "1927", "lived": "1872–1944", "museum": "Cleveland Museum of Art", "url": "https://clevelandart.org/art/1967.215", "aspect": 0.986},
];

export function paintingSrc(id: number, thumb = false): string {
  return `${import.meta.env.BASE_URL}art/${PAINTINGS[id].file}${thumb ? "-t" : ""}.jpg`;
}
