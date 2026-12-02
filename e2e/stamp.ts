/** The time a flow stamps its keys and names with, told apart per worker. The flows run side by side on one database, and two files loaded in the same millisecond on two workers would stamp the same keys. So eight steps per millisecond, the worker's index (TEST_PARALLEL_INDEX, under eight with the config's workers) the remainder: since 36² and every higher power of 36 is a multiple of 8, the last base-36 digits a flow keeps differ between workers too. */
export const stampNow = (): number =>
  Date.now() * 8 + Number(process.env['TEST_PARALLEL_INDEX'] ?? 0);
