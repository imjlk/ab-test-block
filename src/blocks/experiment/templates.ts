import { createBlock } from '@wordpress/blocks';
import { __ } from '@wordpress/i18n';
import type { VariantKey } from '../../types';
import type {
	BlockRecord,
	StarterTemplateId,
	StarterTemplateOption,
} from './editor-types';
import { getPlainTextContent } from './cta';

// Each set isolates one variable. Placeholders should read like real page copy.
function getStarterSeed( template: StarterTemplateId, key: VariantKey ) {
	const newsletter = {
		a: __( 'Subscribe free', 'wptypia-ab-test-block' ),
		b: __( 'Send me the recipes', 'wptypia-ab-test-block' ),
		c: __( 'Get the Sunday letter', 'wptypia-ab-test-block' ),
	};
	const headlines = {
		a: __( 'Free shipping on your first order', 'wptypia-ab-test-block' ),
		b: __( 'Checkout in one fast step', 'wptypia-ab-test-block' ),
		c: __(
			'Limited-time bonus for new customers',
			'wptypia-ab-test-block'
		),
	};
	const offers = {
		a: __( 'Explore free shipping', 'wptypia-ab-test-block' ),
		b: __( 'See one-click checkout', 'wptypia-ab-test-block' ),
		c: __( 'Unlock this week’s bonus', 'wptypia-ab-test-block' ),
	};
	const hero = {
		a: __( 'Find your next weekend walk', 'wptypia-ab-test-block' ),
		b: __(
			'A quiet trail is closer than you think',
			'wptypia-ab-test-block'
		),
		c: __( 'Where will you walk this Saturday?', 'wptypia-ab-test-block' ),
	};
	const pricing = {
		a: __( 'A year of field guides for $60', 'wptypia-ab-test-block' ),
		b: __(
			'Get every field guide for $5 a month',
			'wptypia-ab-test-block'
		),
		c: __(
			'Twelve new field guides, one annual pass',
			'wptypia-ab-test-block'
		),
	};
	const listItems: string[] = [];
	const base = { listItems, supportingText: '' };
	switch ( template ) {
		case 'demo':
			return {
				...base,
				heading: __( 'See how it works', 'wptypia-ab-test-block' ),
				body: __(
					'Bring a question to a free 15-minute demo.',
					'wptypia-ab-test-block'
				),
				cta: {
					a: __( 'Book a demo', 'wptypia-ab-test-block' ),
					b: __( 'Choose a time', 'wptypia-ab-test-block' ),
					c: __( 'Reserve my spot', 'wptypia-ab-test-block' ),
				}[ key ],
			};
		case 'download':
			return {
				...base,
				heading: hero.a,
				body: __(
					'Every route includes a printable map.',
					'wptypia-ab-test-block'
				),
				cta: {
					a: __( 'Download the guide', 'wptypia-ab-test-block' ),
					b: __( 'Get the free guide', 'wptypia-ab-test-block' ),
					c: __( 'Plan my walk', 'wptypia-ab-test-block' ),
				}[ key ],
			};
		case 'newsletter':
			return {
				...base,
				heading: __(
					'What’s for dinner this week?',
					'wptypia-ab-test-block'
				),
				body: __(
					'Every Sunday, get one seasonal recipe and a short shopping list in your inbox.',
					'wptypia-ab-test-block'
				),
				cta: newsletter[ key ],
			};
		case 'hero-cta':
			return {
				...base,
				heading: hero[ key ],
				body: __(
					'Pick a trail by distance, elevation or travel time.',
					'wptypia-ab-test-block'
				),
				supportingText: __(
					'Every route includes a printable map.',
					'wptypia-ab-test-block'
				),
				cta: __( 'Find a trail', 'wptypia-ab-test-block' ),
			};
		case 'pricing-offer':
			return {
				...base,
				heading: pricing[ key ],
				body: __(
					'Billed annually at $60. Cancel before renewal.',
					'wptypia-ab-test-block'
				),
				listItems: [
					__( 'One new guide each month', 'wptypia-ab-test-block' ),
					__( 'Printable trail maps', 'wptypia-ab-test-block' ),
					__( 'Access to the archive', 'wptypia-ab-test-block' ),
				],
				cta: __( 'Choose the annual pass', 'wptypia-ab-test-block' ),
			};
		default:
			return {
				...base,
				heading: headlines[ key ],
				body: __(
					'Browse the latest arrivals and choose your first pair.',
					'wptypia-ab-test-block'
				),
				cta: offers[ key ],
			};
	}
}

export function getStarterTemplateOptions(): StarterTemplateOption[] {
	return [
		{
			id: 'newsletter',
			label: __( 'Newsletter signup', 'wptypia-ab-test-block' ),
			description: __(
				'Test different button labels on the same newsletter invitation.',
				'wptypia-ab-test-block'
			),
		},
		{
			description: __(
				'Heading, body copy, and one primary CTA.',
				'wptypia-ab-test-block'
			),
			id: 'headline-body-button',
			label: __( 'Headline + body + button', 'wptypia-ab-test-block' ),
		},
		{
			description: __(
				'Hero-style message with supporting copy and one CTA.',
				'wptypia-ab-test-block'
			),
			id: 'hero-cta',
			label: __( 'Hero CTA', 'wptypia-ab-test-block' ),
		},
		{
			description: __(
				'Offer framing with pricing bullets and one CTA.',
				'wptypia-ab-test-block'
			),
			id: 'pricing-offer',
			label: __( 'Pricing / offer framing', 'wptypia-ab-test-block' ),
		},
		{
			id: 'demo',
			label: __( 'Book a demo', 'wptypia-ab-test-block' ),
			description: 'book_demo',
		},
		{
			id: 'download',
			label: __( 'Download the guide', 'wptypia-ab-test-block' ),
			description: 'guide_download',
		},
	];
}

export function createStarterTemplateBlocks(
	templateId: StarterTemplateId,
	variantKey: VariantKey
) {
	const seed = getStarterSeed( templateId, variantKey );

	switch ( templateId ) {
		case 'hero-cta':
			return [
				createBlock( 'core/heading', {
					content: seed.heading,
					level: 2,
				} ),
				createBlock( 'core/paragraph', {
					content: seed.body,
				} ),
				createBlock( 'core/paragraph', {
					content: seed.supportingText,
				} ),
				createPrimaryCtaButtonsBlock( seed.cta ),
			] as unknown as BlockRecord[];
		case 'pricing-offer':
			return [
				createBlock( 'core/heading', {
					content: seed.heading,
					level: 3,
				} ),
				createBlock(
					'core/list',
					{},
					seed.listItems.map( ( content ) =>
						createBlock( 'core/list-item', { content } )
					)
				),
				createBlock( 'core/paragraph', {
					content: seed.body,
				} ),
				createPrimaryCtaButtonsBlock( seed.cta ),
			] as unknown as BlockRecord[];
		case 'headline-body-button':
		default:
			return [
				createBlock( 'core/heading', {
					content: seed.heading,
					level: 3,
				} ),
				createBlock( 'core/paragraph', {
					content: seed.body,
				} ),
				createPrimaryCtaButtonsBlock( seed.cta ),
			] as unknown as BlockRecord[];
	}
}

function createPrimaryCtaButtonsBlock( text: string ) {
	return createBlock( 'core/buttons', {}, [
		createBlock( 'core/button', {
			className: 'abtest-cta',
			text,
			url: '#starter-cta',
		} ),
	] );
}

export function isStarterTemplateSeedState( blocks: BlockRecord[] ) {
	if ( blocks.length === 0 ) {
		return true;
	}
	if ( blocks.length !== 1 ) {
		return false;
	}

	const [ firstBlock ] = blocks;

	return (
		firstBlock?.name === 'core/paragraph' &&
		( firstBlock.innerBlocks?.length ?? 0 ) === 0 &&
		getPlainTextContent( firstBlock.attributes.content ) === ''
	);
}
