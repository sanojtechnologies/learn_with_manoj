/** Stands in for Astro's virtual `astro:content` module; unit tests mock it. */
export const getCollection = async (): Promise<unknown[]> => [];
export const defineCollection = <T>(collection: T): T => collection;
