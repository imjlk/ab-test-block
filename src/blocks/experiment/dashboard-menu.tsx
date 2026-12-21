import { PluginMoreMenuItem } from '@wordpress/editor';
import { registerPlugin } from '@wordpress/plugins';
import { useSelect } from '@wordpress/data';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Dashboard } from './dashboard';

// Still reachable in the post editor after the last experiment has been applied.
function EditorMenu() {
	const [ open, setOpen ] = useState( false );
	const postType = useSelect(
		( select: any ) => select( 'core/editor' )?.getCurrentPostType?.(),
		[]
	);
	if (
		! postType ||
		[
			'wp_template',
			'wp_template_part',
			'wp_navigation',
			'wp_block',
		].includes( postType )
	) {
		return null;
	}
	return (
		<>
			<PluginMoreMenuItem
				icon="chart-bar"
				onClick={ () => setOpen( true ) }
			>
				{ __( 'A/B experiments', 'wptypia-ab-test-block' ) }
			</PluginMoreMenuItem>
			{ open && <Dashboard close={ () => setOpen( false ) } /> }
		</>
	);
}

registerPlugin( 'wptypia-ab-test-block-reports', { render: EditorMenu } );
