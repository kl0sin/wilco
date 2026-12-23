// The JSON walk of the leak specs, shared (a spec file imported by another would run its tests there too).

/** Every place in `value` (a key or a value, at any depth) that holds one of `strings` or equals one of `numbers`, with its path. */
export function leaksIn(
  value: unknown,
  strings: readonly string[],
  numbers: readonly number[],
  path = '$',
): string[] {
  if (typeof value === 'string')
    return strings.filter((s) => value.includes(s)).map((s) => `${path} holds ${s}`);
  if (typeof value === 'number') return numbers.includes(value) ? [`${path} is ${value}`] : [];
  if (Array.isArray(value))
    return value.flatMap((item, i) => leaksIn(item, strings, numbers, `${path}[${i}]`));
  if (value !== null && typeof value === 'object')
    return Object.entries(value).flatMap(([key, item]) => [
      ...strings.filter((s) => key.includes(s)).map((s) => `${path} has the key ${s}`),
      ...leaksIn(item, strings, numbers, `${path}.${key}`),
    ]);
  return [];
}
