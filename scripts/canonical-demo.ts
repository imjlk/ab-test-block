type VariantKey = 'a' | 'b';

type CanonicalVariantDefinition = {
	body: string;
	ctaHref: string;
	ctaLabel: string;
	heading: string;
	label: string;
};

type CanonicalExperimentAttributes = {
	blockInstanceId: string;
	goalKey?: string;
	automaticMetric?: 'ctr' | 'conversion';
	loginTarget?: 'guest' | 'member';
	deviceTarget?: 'desktop' | 'mobile';
	utmSource?: string;
	referrerHost?: string;
	manualWinner?: VariantKey;
	productId?: number;
	frontRenderMode?: 'dom-prune' | 'cache' | 'css-hide';
	emitBrowserEvents?: boolean;
	emitClarityHook?: boolean;
	emitDataLayer?: boolean;
	emitKexpLayer?: boolean;
	evaluationWindowDays?: number;
	experimentId: string;
	experimentLabel: string;
	lockWinnerAfterSelection?: boolean;
	minimumClicksPerVariant?: number;
	minimumImpressionsPerVariant?: number;
	previewQueryKey: string;
	stickyAssignment?: boolean;
	stickyScope?: 'experiment' | 'instance';
	trackClicks?: boolean;
	trackImpressions?: boolean;
	variantCount?: 2;
	winnerMode?: 'automatic' | 'manual' | 'off';
};

const DEFAULT_ATTRIBUTES = {
	emitBrowserEvents: true,
	emitClarityHook: false,
	emitDataLayer: false,
	emitKexpLayer: false,
	evaluationWindowDays: 14,
	lockWinnerAfterSelection: true,
	minimumClicksPerVariant: 1,
	minimumImpressionsPerVariant: 100,
	stickyAssignment: true,
	stickyScope: 'instance',
	trackClicks: true,
	trackImpressions: true,
	variantCount: 2,
	winnerMode: 'off',
} as const;

const CANONICAL_VARIANTS: Record< VariantKey, CanonicalVariantDefinition > = {
	a: {
		body: 'Every Sunday, get one seasonal recipe and a short shopping list in your inbox.',
		ctaHref: '#subscribe',
		ctaLabel: 'Subscribe free',
		heading: 'What’s for dinner this week?',
		label: 'Variant A',
	},
	b: {
		body: 'Every Sunday, get one seasonal recipe and a short shopping list in your inbox.',
		ctaHref: '#subscribe',
		ctaLabel: 'Send me the recipes',
		heading: 'What’s for dinner this week?',
		label: 'Variant B',
	},
};

function buildHeadingMarkup( text: string ) {
	return `<!-- wp:heading {"level":3} --><h3 class="wp-block-heading">${ text }</h3><!-- /wp:heading -->`;
}

function buildParagraphMarkup( text: string ) {
	return `<!-- wp:paragraph --><p>${ text }</p><!-- /wp:paragraph -->`;
}

function buildButtonsMarkup( href: string, label: string ) {
	return `<!-- wp:buttons --><div class="wp-block-buttons"><!-- wp:button {"url":"${ href }","className":"abtest-cta"} --><div class="wp-block-button abtest-cta"><a class="wp-block-button__link wp-element-button" href="${ href }">${ label }</a></div><!-- /wp:button --></div><!-- /wp:buttons -->`;
}

function buildVariantMarkup( variantKey: VariantKey ) {
	const variant = CANONICAL_VARIANTS[ variantKey ];

	return `<!-- wp:abtest-block/variant ${ JSON.stringify( {
		variantKey,
		variantLabel: variant.label,
	} ) } --><div class="wp-block-abtest-block-variant" data-abtest-variant="${ variantKey }" data-variant-label="${
		variant.label
	}">${ buildHeadingMarkup( variant.heading ) }${ buildParagraphMarkup(
		variant.body
	) }${ buildButtonsMarkup(
		variant.ctaHref,
		variant.ctaLabel
	) }</div><!-- /wp:abtest-block/variant -->`;
}

export function buildCanonicalExperimentMarkup(
	attributes: CanonicalExperimentAttributes
) {
	return `<!-- wp:abtest-block/test ${ JSON.stringify( {
		...DEFAULT_ATTRIBUTES,
		automaticMetric: 'ctr',
		...attributes,
		weights: {
			a: 50,
			b: 50,
		},
	} ) } -->${ buildVariantMarkup( 'a' ) }${ buildVariantMarkup(
		'b'
	) }<!-- /wp:abtest-block/test -->`;
}

export function getCanonicalExperimentExample() {
	return {
		attributes: {
			automaticMetric: 'ctr',
			blockInstanceId: 'letterdemo01',
			emitBrowserEvents: true,
			emitClarityHook: false,
			emitDataLayer: false,
			emitKexpLayer: false,
			evaluationWindowDays: 14,
			experimentId: 'newsletter_cta',
			experimentLabel: 'Newsletter button copy',
			lockWinnerAfterSelection: true,
			minimumClicksPerVariant: 1,
			minimumImpressionsPerVariant: 100,
			previewQueryKey: 'ab_newsletter_cta',
			stickyAssignment: true,
			stickyScope: 'instance',
			trackClicks: true,
			trackImpressions: true,
			variantCount: 2,
			weights: {
				a: 50,
				b: 50,
				c: 0,
			},
			winnerMode: 'off',
		},
		innerBlocks: ( [ 'a', 'b' ] as const ).map( ( variantKey ) => {
			const variant = CANONICAL_VARIANTS[ variantKey ];

			return {
				attributes: {
					variantKey,
					variantLabel: variant.label,
				},
				innerBlocks: [
					{
						attributes: {
							content: variant.heading,
							level: 3,
						},
						name: 'core/heading',
					},
					{
						attributes: {
							content: variant.body,
						},
						name: 'core/paragraph',
					},
					{
						innerBlocks: [
							{
								attributes: {
									className: 'abtest-cta',
									text: variant.ctaLabel,
									url: variant.ctaHref,
								},
								name: 'core/button',
							},
						],
						name: 'core/buttons',
					},
				],
				name: 'abtest-block/variant',
			};
		} ),
		viewportWidth: 960,
	};
}

export function getCanonicalVariantExample( variantKey: VariantKey = 'a' ) {
	const variant = CANONICAL_VARIANTS[ variantKey ];

	return {
		attributes: {
			variantKey,
			variantLabel: variant.label,
		},
		innerBlocks: [
			{
				attributes: {
					content: variant.heading,
					level: 3,
				},
				name: 'core/heading',
			},
			{
				attributes: {
					content: variant.body,
				},
				name: 'core/paragraph',
			},
			{
				innerBlocks: [
					{
						attributes: {
							className: 'abtest-cta',
							text: variant.ctaLabel,
							url: variant.ctaHref,
						},
						name: 'core/button',
					},
				],
				name: 'core/buttons',
			},
		],
	};
}
