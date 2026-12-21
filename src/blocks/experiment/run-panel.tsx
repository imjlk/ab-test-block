import { StoreGoal } from './audience';
import {
	Notice,
	PanelBody,
	SelectControl,
	TextControl,
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { sanitizeKey } from '../../lib/experiment';
import { generateBlockInstanceId } from '../../lib/ids';
import { getDuplicateAttributes } from './identity';
import type { AbTestExperimentAttributes } from '../../types';

export function RunPanel( {
	config,
	update,
}: {
	config: AbTestExperimentAttributes;
	update: ( value: Partial< AbTestExperimentAttributes > ) => void;
} ) {
	const [ draft, setDraft ] = useState< string >();
	const key = config.goalKey ?? '';
	const goal = sanitizeKey( draft ?? key, 48 );
	return (
		<PanelBody
			title={ __( 'Schedule and goals', 'wptypia-ab-test-block' ) }
			initialOpen={ false }
		>
			<SelectControl
				label={ __( 'Status', 'wptypia-ab-test-block' ) }
				value={ config.runState }
				options={ [
					{
						label: __( 'Running', 'wptypia-ab-test-block' ),
						value: 'running',
					},
					{
						label: __( 'Paused', 'wptypia-ab-test-block' ),
						value: 'paused',
					},
					{
						label: __( 'Ended', 'wptypia-ab-test-block' ),
						value: 'ended',
					},
				] }
				onChange={ ( runState ) => update( { runState } ) }
				help={ __(
					'Outside the schedule, tracking stops. Paused tests show A. Ended tests show the saved winner or A.',
					'wptypia-ab-test-block'
				) }
			/>
			<TextControl
				label={ __( 'Start (UTC)', 'wptypia-ab-test-block' ) }
				type="datetime-local"
				value={ config.startUTC ?? '' }
				onChange={ ( value ) =>
					update( { startUTC: value || undefined } )
				}
			/>
			<TextControl
				label={ __( 'End (UTC)', 'wptypia-ab-test-block' ) }
				type="datetime-local"
				value={ config.endUTC ?? '' }
				onChange={ ( value ) =>
					update( { endUTC: value || undefined } )
				}
			/>
			{ config.startUTC &&
				config.endUTC &&
				config.endUTC <= config.startUTC && (
					<Notice status="warning" isDismissible={ false }>
						{ __(
							'End must be after start. Tracking is paused.',
							'wptypia-ab-test-block'
						) }
					</Notice>
				) }
			<TextControl
				label={ __( 'Conversion goal', 'wptypia-ab-test-block' ) }
				value={ draft ?? key }
				placeholder="signup"
				maxLength={ 48 }
				onChange={ setDraft }
				onBlur={ () => {
					if ( key !== goal ) {
						update( {
							...getDuplicateAttributes(
								generateBlockInstanceId()
							),
							goalKey: goal || undefined,
							automaticMetric: goal
								? config.automaticMetric
								: 'ctr',
						} );
					}
					setDraft( undefined );
				} }
				onKeyDown={ ( event ) => {
					if (
						! event.nativeEvent.isComposing &&
						event.key === 'Enter'
					) {
						event.preventDefault();
						event.currentTarget.blur();
					} else if ( event.key === 'Escape' ) {
						setDraft( undefined );
					}
				} }
				help={ __(
					'Use a–z, 0–9, - or _. Changing the goal starts a new experiment.',
					'wptypia-ab-test-block'
				) }
			/>
			{ goal && (
				<>
					<p>
						{ __(
							'Add this CSS class to a block on the confirmation page on this site.',
							'wptypia-ab-test-block'
						) }
					</p>
					<code
						dir="ltr"
						style={ {
							overflowWrap: 'anywhere',
							userSelect: 'all',
						} }
					>{ `abtest-goal-${ goal }` }</code>
					{ ! config.trackImpressions && (
						<Notice status="warning" isDismissible={ false }>
							{ __(
								'Enable impression tracking to measure conversions.',
								'wptypia-ab-test-block'
							) }
						</Notice>
					) }
				</>
			) }
			<StoreGoal config={ config } update={ update } />
		</PanelBody>
	);
}
