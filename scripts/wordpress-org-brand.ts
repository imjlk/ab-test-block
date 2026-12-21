import { locales } from './locales';
import { chromium } from 'playwright';

// Original vector artwork. Use the same two letterforms in every size.
const ink = '#092f2b';
const paper = '#f9f9ee';
const mint = '#a2f1c1';
const lilac = '#c3b5ff';
const mark = `
	<g transform="rotate(-11 63 68)">
		<rect x="6" y="5" width="119" height="130" rx="18" fill="${ mint }" stroke="${ ink }" stroke-width="5" />
		<path fill="${ ink }" fill-rule="evenodd" d="M21 111 52 29H78L109 111H87L81 93H49L43 111ZM54 77H76L65 45Z"/>
	</g>
	<g transform="rotate(9 151 117)">
		<rect x="97" y="51" width="116" height="132" rx="18" fill="${ lilac }" stroke="${ ink }" stroke-width="5"/>
		<path fill="${ ink }" fill-rule="evenodd" d="M121 76H158Q186 76 186 97Q186 110 174 115Q190 119 190 135Q190 159 160 159H121ZM141 92V109H156Q166 109 166 100Q166 92 156 92ZM141 124V143H158Q169 143 169 133Q169 124 158 124Z"/>
	</g>
	<g stroke="${ ink }" stroke-width="4" stroke-linejoin="round" fill="${ paper }">
		<path d="M182 136 192 188 204 174 217 195 229 187 216 167 234 165Z"/>
	</g>
	<path d="M189 122 197 110M202 132 217 130M174 121 169 111" stroke="${ paper }" stroke-width="4" stroke-linecap="round"/>
`;

function banner( {
	code,
	rtl,
	headline,
	subtitle,
}: ( typeof locales )[ number ] ) {
	const x = rtl ? 732 : 40;
	const dir = rtl ? 'rtl' : 'ltr';
	return `<svg xmlns="http://www.w3.org/2000/svg" lang="${ code.replace(
		'_',
		'-'
	) }" width="772" height="250" viewBox="0 0 772 250">
		<defs><pattern id="dots" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#538479" /></pattern>
		<linearGradient id="fade"><stop stop-color="black"/><stop offset="0.56" stop-color="white"/></linearGradient>
		<mask id="grid"><rect x="355" width="417" height="250" fill="url(#fade)"/></mask></defs>
		<rect lang="${ code.replace(
			'_',
			'-'
		) }" width="772" height="250" fill="${ ink }"/>
		<rect transform="${
			rtl ? 'translate(772 0) scale(-1 1)' : ''
		}" x="355" width="417" height="250" fill="url(#dots)" opacity=".65" mask="url(#grid)"/>
		<g font-family="Arial, sans-serif">
			<text text-anchor="${
				rtl ? 'end' : 'start'
			}" x="${ x }" y="48" font-size="21" letter-spacing=".4" font-weight="700" fill="${ lilac }">WPTypia</text>
			<text text-anchor="${ rtl ? 'end' : 'start' }" x="${
				rtl ? 735 : 37
			}" y="108" font-size="57" letter-spacing="-2.8" font-weight="700" fill="${ paper }">A/B Test Block</text>
			<text direction="${ dir }" x="${ x }" y="153" font-size="23" fill="${ mint }" font-weight="bold">${ headline }</text>
			<text direction="${ dir }" x="${ x }" y="185" font-size="20" fill="${ paper }">${ subtitle }</text>
		</g>
		<g transform="translate(${ rtl ? 57 : 476 } 31) scale(1.02)">${ mark }</g>
	</svg>`;
}

async function main() {
	const browser = await chromium.launch();
	try {
		for ( const scale of [ 1, 2 ] ) {
			const page = await browser.newPage( { deviceScaleFactor: scale } );
			for ( const locale of locales ) {
				await page.setContent(
					`<style>body{margin:0}</style>${ banner( locale ) }`
				);
				await page.locator( 'text' ).evaluateAll( async ( labels ) => {
					await document.fonts.ready;
					for ( const text of labels as SVGTextElement[] ) {
						let size = Number( text.getAttribute( 'font-size' ) );
						while (
							text.getComputedTextLength() > 400 &&
							size > 15
						) {
							text.setAttribute( 'font-size', String( --size ) );
						}
						const box = text.getBBox();
						if (
							box.x < 26 ||
							box.x + box.width > 746 ||
							box.width > 406 ||
							box.height < 8
						) {
							throw new Error(
								'Check banner copy: ' + text.textContent
							);
						}
					}
				} );
				await page.locator( 'svg' ).screenshot( {
					path: `.wordpress-org/banner-${ 772 * scale }x${
						250 * scale
					}${ locale.suffix }.png`,
				} );
			}
			await page.setContent(
				`<style>body{margin:0}</style><svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 256 256"><rect width="256" height="256" rx="46" fill="${ ink }"/><g transform="translate(27 39) scale(.90)">${ mark }</g></svg>`
			);
			await page.locator( 'svg' ).screenshot( {
				path: `.wordpress-org/icon-${ 128 * scale }x${
					128 * scale
				}.png`,
				omitBackground: true,
			} );
			await page.close();
		}
	} finally {
		await browser.close();
	}
}

main();
