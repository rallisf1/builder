export type Section = {
	id: string;
	content: Content;
	index: number;
	symbol: Symbol;
	page: string;
}

export type Symbol = {
	id: string;
	name: string;
	code: Block_Code,
	fields: Array<Field>;
	content: Content;
	created_at?: string;
	site: string;
}

export type Block_Code = {
	html: string;
	css: string;
	js: string;
}

export type Page_Code = {
	html: {
		head: string;
		below: string;
	};
	css: string;
	js: string;
}

export type Content = {
	en: {
		[field_key?: string]: any; //
	};
	[locale: string]: {
		[field_key?: string]: any; //
	};
}

export type Field = {
	id: string,
	key: string,
	label: string,
	type: string,
	fields: Array<Field>,
	options: object,
	is_static: boolean,
	value?: any
}

export type Page = {
	id: string;
	name: string;
	url: string;
	code: Page_Code;
	fields: Array<Field>;
	content: Content;
	site: string;
	parent: string | null;
	created_at?: string;
}

export type Site = {
	id: string;
	name: string;
	url: string;
	code: Page_Code;
	fields: Array<Field>;
	content: Content;
	active_deployment?: object | null;
	created_at?: string;
}

export type User = {
	id: string;
	email: string;
	server_member: boolean;
	admin: boolean;
	role: 'DEV' | 'EDITOR';
	created_at: string;
}

export type Base = { id: string; site: string; name: string; fields: Field[]; parent_base: string | null; revision?: number }
export type BaseRecord = { id: string; site: string; base: string; parent: string | null; name: string; content: Content; published: boolean; revision?: number; created_at?: string }
export type BasePage = { page: string; site: string; base: string; prefix: string; slug_field: string; revision?: number }

export type Site_Data = {
	site: Site;
	pages: Array<Page>;
	sections: Array<Section>;
	symbols: Array<Symbol>;
	bases?: Base[];
	base_records?: BaseRecord[];
	base_pages?: BasePage[];
}
export { default } from './Primo.svelte'
export { default as BaseFields } from './components/GenericFields.svelte'
export { getEmptyValue } from './field-content.js'
export { default as PrimoPage } from './views/editor/Page.svelte'
export { database_subscribe, storage_subscribe, realtime_subscribe } from './database.js'
export { deploy, deploy_subscribe } from './deploy.js'
export { locale, locked_blocks } from './stores/app/misc.js'
export { site, content } from './stores/data/site.js'
export { default as activePage } from './stores/app/activePage.js'
export { default as fieldTypes } from './stores/app/fieldTypes.js'
export { default as modal } from './stores/app/modal.js'
export * as utils from './utils.js'
export * as components from './components/index.js'
export { languages } from './const.js'
export const Page: typeof import('./const.js').Page
export const Site: typeof import('./const.js').Site
export { default as PrimoFieldTypes } from './field-types/index.js'
export const stores: {
	saved: typeof import('./stores/app/misc.js').saved
	onMobile: typeof import('./stores/app/misc.js').onMobile
	userRole: typeof import('./stores/app/misc.js').userRole
}
export { registerProcessors } from './component.js'
export { processCode } from './utils.js'
export { buildStaticPage, getPageData, get_content_with_static } from './stores/helpers.js'
export { validate_site_structure_v2 } from './converter.js'
export { createUUID } from './utilities.js'
export { formatRelativeTime } from './relative-time.js'
