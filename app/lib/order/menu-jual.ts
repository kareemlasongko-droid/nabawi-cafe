/** Filter katalog hanya ke menu yang memiliki minimal satu baris resep. */
export type MenuBerId = { id: number; draf?: boolean };
export type BarisResepMenu = { menu_id: number };

export function hanyaMenuDenganResep<T extends MenuBerId>(
  menu: T[],
  resep: BarisResepMenu[],
): T[] {
  const punyaResep = new Set(resep.map((baris) => baris.menu_id));
  return menu.filter((item) => !item.draf && punyaResep.has(item.id));
}
