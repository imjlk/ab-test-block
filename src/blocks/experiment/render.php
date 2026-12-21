<?php
/**
 * Front-end markup for a single A/B test.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

list( $ab_test_block_context, $ab_test_block_html ) = ab_test_block_prepare_render( $block, $attributes );
$ab_test_block_label = $ab_test_block_context['showRuntimeLabel']
	? ab_test_block_format_runtime_label(
		$ab_test_block_context['experimentId'],
		$ab_test_block_context['resolvedVariant'],
		$ab_test_block_context['resolvedSource']
	)
	: '';
$ab_test_block_wrapper = get_block_wrapper_attributes(
	array(
		'data-abtest-front-render-mode' => $ab_test_block_context['frontRenderMode'],
		'data-wp-context'               => wp_json_encode( $ab_test_block_context ),
		'data-wp-interactive'           => 'abtest-block',
		'data-wp-init'                  => 'callbacks.mount',
	)
);
?>
<section
	<?php
	// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Escaped by get_block_wrapper_attributes().
	echo $ab_test_block_wrapper;
	?>
>
	<?php if ( $ab_test_block_label ) : ?>
		<p class="wp-block-abtest-block-test__runtime-label"><?php echo esc_html( $ab_test_block_label ); ?></p>
	<?php endif; ?>
	<?php if ( $ab_test_block_context['initialError'] ) : ?>
		<p class="wp-block-abtest-block-test__runtime-error"><?php echo esc_html( $ab_test_block_context['initialError'] ); ?></p>
	<?php endif; ?>
	<div class="wp-block-abtest-block-test__runtime-variants">
		<?php
		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Rendered inner blocks must retain their own markup.
		echo $ab_test_block_html;
		?>
	</div>
</section>
