/** O número que ordena as versões do computador. Compilação, central e programa usam só este. */
export function desktopCode(name: string): number { const [a = 0, b = 0, c = 0] = name.split('.').map(Number); return a * 1_000_000 + b * 1000 + c; }
