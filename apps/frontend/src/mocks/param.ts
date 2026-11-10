/**
 * Parameter query di luar daftar yang dikenal. Backend memakai `forbidNonWhitelisted`, jadi nama parameter yang salah
 * dijawab 400 "property ... should not exist". Mock harus meniru ini supaya bug seperti `search` (seharusnya `q`) tidak
 * lolos diam-diam saat uji dengan mock.
 */
export const paramAsing = (query: URLSearchParams, dikenal: Iterable<string>): string[] => {
  const sah = new Set(dikenal);
  return [...new Set(query.keys())].filter((k) => !sah.has(k));
};
