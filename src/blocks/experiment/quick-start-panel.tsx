import { Button, TextControl } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import type { VariantKey } from '../../types';
import {
	checkButtonLabels,
	isTestDestination,
	type ButtonLabels,
	type ButtonTest,
} from './quick-start';

export function QuickStartPanel( {
	keys,
	linksOnly = false,
	test,
	onApply,
}: {
	keys: VariantKey[];
	linksOnly?: boolean;
	test?: ButtonTest;
	onApply: ( labels: ButtonLabels, url: string ) => void;
} ) {
	const [ labels, setLabels ] = useState< ButtonLabels >(
		test?.labels ?? {
			a: '',
			b: '',
			c: '',
		}
	);
	const [ destination, setDestination ] = useState( test?.url ?? '' );
	const [ touched, setTouched ] = useState( false );
	const labelState = checkButtonLabels(
		keys.map( ( key ) => labels[ key ] )
	);
	// A converted button starts with two identical copies. Invite the
	// author to change B immediately, leaving the saved blocks untouched.
	const [ expanded, setExpanded ] = useState( labelState !== 'ready' );
	const editTitle = __( 'Edit buttons together', 'wptypia-ab-test-block' );
	if ( test && ! expanded ) {
		return (
			<Button
				className="abtb-edit-buttons"
				variant="link"
				onClick={ () => setExpanded( true ) }
			>
				{ editTitle }
			</Button>
		);
	}
	const samples = {
		a: __( 'Subscribe free', 'wptypia-ab-test-block' ),
		b: __( 'Send me the recipes', 'wptypia-ab-test-block' ),
		c: __( 'Get the Sunday letter', 'wptypia-ab-test-block' ),
	};
	const validUrl = isTestDestination( destination );
	const changed =
		! test ||
		test.url !== destination.trim() ||
		keys.some( ( key ) => test.labels[ key ] !== labels[ key ].trim() );
	const ready =
		changed && validUrl && ( linksOnly || labelState === 'ready' );
	let hint: string = ! linksOnly
		? __(
				'Each variant gets a button with the same destination. Edit the buttons like any other block.',
				'wptypia-ab-test-block'
		  )
		: __(
				'Only sample button links will change.',
				'wptypia-ab-test-block'
		  );
	if ( test ) {
		hint = __(
			'Editing buttons keeps the current results. Start a new experiment to measure new copy separately.',
			'wptypia-ab-test-block'
		);
	}
	if (
		! linksOnly &&
		( labelState === 'duplicate' ||
			( labelState === 'empty' && destination.trim() ) )
	) {
		hint = __(
			'Give each button different text.',
			'wptypia-ab-test-block'
		);
	} else if ( ! validUrl && ( touched || destination.trim() ) ) {
		hint = __(
			'Use a web address, /path or #section. Replace sample links.',
			'wptypia-ab-test-block'
		);
	}

	function apply() {
		if ( ! ready ) {
			setTouched( true );
			return;
		}
		onApply( labels, destination.trim() );
	}
	const setupTitle = ! linksOnly
		? __( 'Quick button test', 'wptypia-ab-test-block' )
		: __( 'Replace sample links', 'wptypia-ab-test-block' );
	const title = test ? editTitle : setupTitle;
	const setupAction = linksOnly
		? __( 'Apply link', 'wptypia-ab-test-block' )
		: __( 'Create buttons', 'wptypia-ab-test-block' );
	return (
		<div className="abtb-quick" role="group" aria-label={ title }>
			<div className="abtb-quick__top">
				<strong>{ title }</strong>
				{ test && (
					<Button
						variant="link"
						onClick={ () => {
							setLabels( test.labels );
							setDestination( test.url );
							setTouched( false );
							setExpanded( false );
						} }
					>
						{ __( 'Cancel', 'wptypia-ab-test-block' ) }
					</Button>
				) }
				{ ! test &&
					! linksOnly &&
					keys.every( ( key ) => ! labels[ key ] ) && (
						<Button
							variant="link"
							onClick={ () => setLabels( samples ) }
						>
							{ __(
								'Use example text',
								'wptypia-ab-test-block'
							) }
						</Button>
					) }
			</div>
			{ ! linksOnly && (
				<div className="abtb-quick__labels">
					{ keys.map( ( key ) => (
						<TextControl
							__next40pxDefaultSize
							__nextHasNoMarginBottom
							key={ key }
							label={ sprintf(
								/* translators: %s is the variant letter, for example A. */
								__( 'Button text %s', 'wptypia-ab-test-block' ),
								key.toUpperCase()
							) }
							placeholder={ samples[ key ] }
							value={ labels[ key ] }
							onChange={ ( value ) =>
								setLabels( ( prev ) => ( {
									...prev,
									[ key ]: value,
								} ) )
							}
						/>
					) ) }
				</div>
			) }
			<div className="abtb-quick__target">
				<TextControl
					__next40pxDefaultSize
					__nextHasNoMarginBottom
					label={ __( 'Shared link', 'wptypia-ab-test-block' ) }
					dir="ltr"
					inputMode="url"
					placeholder="https://example.com/signup"
					value={ destination }
					onChange={ setDestination }
					onBlur={ () => setTouched( true ) }
					onKeyDown={ ( event ) => {
						if (
							event.key === 'Enter' &&
							! event.nativeEvent.isComposing
						) {
							event.preventDefault();
							apply();
						}
					} }
				/>
				<Button
					__next40pxDefaultSize
					variant="primary"
					onClick={ apply }
					disabled={ ! ready }
				>
					{ test
						? __( 'Update buttons', 'wptypia-ab-test-block' )
						: setupAction }
				</Button>
			</div>
			<div className="abtb-quick__hint" role="status">
				{ hint }
			</div>
		</div>
	);
}

export function SetupGuide( { goalKey }: { goalKey?: string } ) {
	return (
		<ol className="abtb-guide">
			<li>
				{ __(
					'Compare the variants and check their links. Change one thing at a time.',
					'wptypia-ab-test-block'
				) }
			</li>
			{ goalKey && (
				<li>
					{ sprintf(
						/* translators: %s is the conversion goal key. */
						__(
							'Add the goal “%s” to your confirmation page to count conversions.',
							'wptypia-ab-test-block'
						),
						goalKey
					) }{ ' ' }
					<code dir="ltr" style={ { userSelect: 'all' } }>
						{ `abtest-goal-${ goalKey }` }
					</code>
				</li>
			) }
			<li>
				{ __(
					'Save or publish, then open the post and click a button. Variant previews do not count.',
					'wptypia-ab-test-block'
				) }
			</li>
			<li>
				{ __(
					'Return to the editor and choose View results. Refresh the results to see new clicks.',
					'wptypia-ab-test-block'
				) }
			</li>
		</ol>
	);
}
