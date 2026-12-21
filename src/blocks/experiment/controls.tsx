import { Button, PanelBody, TextControl } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import {
	allocateTraffic,
	equalizeWeights,
	getVariantKeys,
} from '../../lib/experiment';
import type {
	AbTestExperimentAttributes,
	AbTestTrafficWeights,
	VariantKey,
} from '../../types';

type FieldProps = {
	label: string;
	value: string;
	help?: string;
	disabled?: boolean;
	maxLength?: number;
	min?: number;
	max?: number;
	onCommit: ( value: string ) => void;
};

// Keep partial input local. In particular, deleting a number or typing a space
// in the middle of an experiment name must not reset the field to its default.
export function ExperimentField( { value, onCommit, ...props }: FieldProps ) {
	const [ draft, setDraft ] = useState< string >();
	return (
		<TextControl
			{ ...props }
			type={ props.min === undefined ? 'text' : 'number' }
			value={ draft ?? value }
			onChange={ setDraft }
			onKeyDown={ ( event ) => {
				if ( event.nativeEvent.isComposing ) {
					return;
				}
				if ( event.key === 'Enter' ) {
					event.preventDefault();
					event.currentTarget.blur();
				} else if ( event.key === 'Escape' ) {
					setDraft( undefined );
				}
			} }
			onBlur={ () => {
				if ( draft !== undefined && draft.trim() && draft !== value ) {
					onCommit( draft.trim() );
				}
				setDraft( undefined );
			} }
		/>
	);
}

export function TrafficPanel( {
	attributes: { variantCount, weights },
	onChange,
}: {
	attributes: AbTestExperimentAttributes;
	onChange: ( weights: AbTestTrafficWeights ) => void;
} ) {
	const keys = getVariantKeys( variantCount );
	return (
		<PanelBody
			title={ __( 'Traffic Allocation', 'wptypia-ab-test-block' ) }
		>
			<div
				className="wp-block-abtest-block-test__split"
				aria-hidden="true"
			>
				{ keys.map( ( key ) => (
					<span
						key={ key }
						style={ { width: `${ weights[ key ] ?? 0 }%` } }
					/>
				) ) }
			</div>
			<div className="wp-block-abtest-block-test__weights">
				{ keys.map( ( key ) => (
					<ExperimentField
						key={ key }
						label={ sprintf(
							/* translators: %s is a variant letter. */
							__( 'Weight %s (%%)', 'wptypia-ab-test-block' ),
							key.toUpperCase()
						) }
						min={ 0 }
						max={ 100 }
						value={ String( weights[ key ] ?? 0 ) }
						onCommit={ ( value ) =>
							onChange(
								allocateTraffic(
									weights,
									variantCount,
									key,
									Number( value )
								)
							)
						}
					/>
				) ) }
			</div>
			<p className="wp-block-abtest-block-test__sidebar-note">
				{ __(
					'Change one percentage and the other shares adjust to keep the total at 100%.',
					'wptypia-ab-test-block'
				) }
			</p>
			<Button
				variant="secondary"
				onClick={ () => onChange( equalizeWeights( variantCount ) ) }
			>
				{ __( 'Equalize weights', 'wptypia-ab-test-block' ) }
			</Button>
		</PanelBody>
	);
}

export function VariantSwitcher( {
	keys,
	active,
	weights,
	onSelect,
}: {
	keys: VariantKey[];
	active: VariantKey;
	weights: AbTestTrafficWeights;
	onSelect: ( key: VariantKey ) => void;
} ) {
	return (
		<div
			className="wp-block-abtest-block-test__switcher"
			role="group"
			aria-label={ __( 'Edit a variant', 'wptypia-ab-test-block' ) }
		>
			{ keys.map( ( key ) => (
				<button
					key={ key }
					type="button"
					aria-pressed={ active === key }
					onClick={ () => onSelect( key ) }
				>
					<strong>{ key.toUpperCase() }</strong>
					<span>{ weights[ key ] }%</span>
				</button>
			) ) }
		</div>
	);
}
