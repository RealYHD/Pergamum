/* Ambient types for the optional citeproc-js peer dependency (CJS, no types). */
declare module 'citeproc' {
	export interface CiteprocEngine {
		updateItems(ids: string[]): void;
		previewCitationCluster(
			cluster: unknown,
			citationsPre: unknown[],
			citationsPost: unknown[],
			format: string
		): string;
		makeBibliography(): [unknown, string[]];
	}
	export interface CiteprocModule {
		Engine: new (sys: unknown, styleXml: string, lang: string) => CiteprocEngine;
	}
	const CSL: CiteprocModule;
	export default CSL;
}
