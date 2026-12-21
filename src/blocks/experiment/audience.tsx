import { PanelBody, SelectControl, TextControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { useSelect } from '@wordpress/data';
import { referringHost } from '../../lib/planning';
import { AudiencePreview } from './planning';
import { generateBlockInstanceId } from '../../lib/ids';
import { getDuplicateAttributes } from './identity';
import type { AbTestExperimentAttributes as Config } from '../../types';

export type Settings = {
	config: Config;
	update: ( value: Partial< Config > ) => void;
};

function OptionalSetting( {
	value,
	label,
	placeholder,
	save,
	numeric = false,
}: {
	value: string;
	label: string;
	placeholder: string;
	save: ( value: string ) => void;
	numeric?: boolean;
} ) {
	const [ draft, setDraft ] = useState< string >();
	return (
		<TextControl
			type={ numeric ? 'number' : 'text' }
			min={ numeric ? 1 : undefined }
			label={ label }
			value={ draft ?? value }
			placeholder={ placeholder }
			onChange={ setDraft }
			onKeyDown={ ( event ) => {
				if ( event.key === 'Escape' ) {
					setDraft( undefined );
				} else if (
					! event.nativeEvent.isComposing &&
					event.key === 'Enter'
				) {
					event.preventDefault();
					event.currentTarget.blur();
				}
			} }
			onBlur={ () => {
				if ( draft !== undefined && draft.trim() !== value ) {
					save( draft.trim().toLowerCase() );
				}
				setDraft( undefined );
			} }
		/>
	);
}

export function AudiencePanel( { config, update }: Settings ) {
	// New targeting must not inherit results or a lock from a different population.
	const start = ( change: Partial< Config > ) =>
		update( {
			...getDuplicateAttributes( generateBlockInstanceId() ),
			...change,
		} );
	const all = __( 'All', 'wptypia-ab-test-block' );
	return (
		<PanelBody
			initialOpen={ false }
			title={ __( 'Audience', 'wptypia-ab-test-block' ) }
		>
			<p>
				{ __(
					'All filters must match. Other visitors see A without tracking. Changing filters starts a new experiment.',
					'wptypia-ab-test-block'
				) }
			</p>
			<SelectControl
				label={ __( 'Device', 'wptypia-ab-test-block' ) }
				value={ config.deviceTarget }
				options={ [
					{ label: all, value: 'all' },
					{
						label: __(
							'Mobile and tablet',
							'wptypia-ab-test-block'
						),
						value: 'mobile',
					},
					{
						label: __( 'Desktop', 'wptypia-ab-test-block' ),
						value: 'desktop',
					},
				] }
				onChange={ ( deviceTarget ) => start( { deviceTarget } ) }
			/>
			<SelectControl
				label={ __( 'Login status', 'wptypia-ab-test-block' ) }
				value={ config.loginTarget }
				options={ [
					{ label: all, value: 'all' },
					{
						label: __( 'Signed in', 'wptypia-ab-test-block' ),
						value: 'member',
					},
					{
						label: __( 'Signed out', 'wptypia-ab-test-block' ),
						value: 'guest',
					},
				] }
				onChange={ ( loginTarget ) => start( { loginTarget } ) }
			/>
			<OptionalSetting
				label="utm_source"
				value={ config.utmSource ?? '' }
				placeholder="newsletter"
				save={ ( value ) =>
					start( { utmSource: value.slice( 0, 80 ) || undefined } )
				}
			/>
			<OptionalSetting
				label={ __( 'Referring domain', 'wptypia-ab-test-block' ) }
				value={ config.referrerHost ?? '' }
				placeholder="example.org"
				save={ ( value ) => {
					const host = referringHost( value );
					if ( host === undefined || host === config.referrerHost ) {
						return;
					}
					start( {
						referrerHost: host.slice( 0, 253 ) || undefined,
					} );
				} }
			/>
			<AudiencePreview config={ config } />
		</PanelBody>
	);
}

export function StoreGoal( { config, update }: Settings ) {
	const enabled = useSelect(
		( select: any ) =>
			!! select( 'core/editor' )?.getEditorSettings?.()?.abTestBlockSales,
		[]
	);
	if ( ! enabled ) {
		return null;
	}
	return (
		<>
			<hr />
			<OptionalSetting
				label={ __(
					'WooCommerce product ID',
					'wptypia-ab-test-block'
				) }
				numeric
				value={ config.productId ? String( config.productId ) : '' }
				placeholder="123"
				save={ ( value ) => {
					const productId = Number( value );
					if (
						Number.isInteger( productId ) &&
						productId >= 0 &&
						productId <= 4294967295
					) {
						update( {
							...getDuplicateAttributes(
								generateBlockInstanceId()
							),
							productId: productId || undefined,
						} );
					}
				} }
			/>
			<p>
				{ __(
					'Changing the product starts a new experiment. A one-hour cookie links impressions to checkout.',
					'wptypia-ab-test-block'
				) }
			</p>
		</>
	);
}
