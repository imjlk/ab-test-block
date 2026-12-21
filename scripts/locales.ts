// The base images are used for English and as the directory fallback.
export const locales = [
	[
		'en_US',
		'English',
		'Which button gets more clicks?',
		'Compare clicks and conversions in the editor.',
		'The Sunday Letter',
	],
	[
		'ko_KR',
		'한국어',
		'어떤 버튼을 더 많이 누를까요?',
		'편집기에서 클릭과 전환을 비교하세요.',
		'일요일의 편지',
	],
	[
		'ja',
		'日本語',
		'どちらのボタンが人気？',
		'エディターでクリックと成果を比較。',
		'日曜日の便り',
	],
	[
		'de_DE',
		'Deutsch',
		'Welcher Button wird öfter angeklickt?',
		'Klicks und Conversions im Editor vergleichen.',
		'Der Sonntagsbrief',
	],
	[
		'es_ES',
		'Español',
		'¿Qué botón recibe más clics?',
		'Compara clics y conversiones en el editor.',
		'La carta del domingo',
	],
	[
		'fr_FR',
		'Français',
		'Quel bouton attire le plus de clics ?',
		'Comparez clics et conversions dans l’éditeur.',
		'La lettre du dimanche',
	],
	[
		'pt_BR',
		'Português do Brasil',
		'Qual botão recebe mais cliques?',
		'Compare cliques e conversões no editor.',
		'A carta de domingo',
	],
	[
		'it_IT',
		'Italiano',
		'Quale pulsante riceve più clic?',
		'Confronta clic e conversioni nell’editor.',
		'La lettera della domenica',
	],
	[
		'nl_NL',
		'Nederlands',
		'Welke knop krijgt meer klikken?',
		'Vergelijk klikken en conversies in de editor.',
		'De zondagsbrief',
	],
	[
		'pl_PL',
		'Polski',
		'Który przycisk ma więcej kliknięć?',
		'Porównaj kliknięcia i konwersje w edytorze.',
		'Niedzielny list',
	],
	[
		'ru_RU',
		'Русский',
		'На какую кнопку нажимают чаще?',
		'Сравните клики и конверсии в редакторе.',
		'Воскресное письмо',
	],
	[
		'tr_TR',
		'Türkçe',
		'Hangi düğme daha çok tıklanıyor?',
		'Düzenleyicide tıklama ve dönüşümleri kıyaslayın.',
		'Pazar mektubu',
	],
	[
		'vi',
		'Tiếng Việt',
		'Nút nào được nhấp nhiều hơn?',
		'So sánh lượt nhấp và chuyển đổi ngay khi soạn.',
		'Thư Chủ nhật',
	],
	[
		'fa_IR',
		'فارسی',
		'کدام دکمه بیشتر کلیک می‌شود؟',
		'کلیک‌ها و تبدیل‌ها را در ویرایشگر مقایسه کنید.',
		'نامهٔ یکشنبه',
	],
	[
		'id_ID',
		'Bahasa Indonesia',
		'Tombol mana yang lebih sering diklik?',
		'Bandingkan klik dan konversi di editor.',
		'Surat Hari Minggu',
	],
	[
		'sv_SE',
		'Svenska',
		'Vilken knapp får flest klick?',
		'Jämför klick och konverteringar i redigeraren.',
		'Söndagsbrevet',
	],
	[
		'cs_CZ',
		'Čeština',
		'Na které tlačítko čtenáři klikají víc?',
		'Porovnejte kliknutí a konverze v editoru.',
		'Nedělní dopis',
	],
	[
		'hu_HU',
		'Magyar',
		'Melyik gombra kattintanak többen?',
		'Kattintások és konverziók a szerkesztőben.',
		'Vasárnapi levél',
	],
	[
		'zh_CN',
		'简体中文',
		'哪个按钮更吸引人点击？',
		'直接在编辑器中比较点击和转化。',
		'周日来信',
	],
	[
		'ar',
		'العربية',
		'أيّ الزرّين يحصد نقرات أكثر؟',
		'قارن النقرات والتحويلات في المحرّر.',
		'رسالة الأحد',
	],
].map( ( [ code, name, headline, subtitle, title ] ) => ( {
	code,
	name,
	headline,
	subtitle,
	title,
	rtl: code === 'ar' || code === 'fa_IR',
	suffix: code === 'en_US' ? '' : '-' + code,
} ) );

export const editorHandle = 'abtest-block-test-editor-script';
export function catalogPath( code: string ) {
	return (
		'languages/js/wptypia-ab-test-block-' +
		code +
		'-' +
		editorHandle +
		'.json'
	);
}
