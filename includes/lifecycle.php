<?php
/**
 * UTC schedules and the private record of runs removed from a saved post.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function ab_test_block_schedule_value( $value ) {
	if ( '' === $value ) {
		return '';
	}
	if ( ! is_string( $value ) || ! preg_match( '/^\d{4}-\d\d-\d\dT\d\d:\d\d$/D', $value ) ) {
		return 'invalid';
	}
	$date = DateTimeImmutable::createFromFormat( '!Y-m-d\TH:i', $value, new DateTimeZone( 'UTC' ) );
	return $date && $date->format( 'Y-m-d\TH:i' ) === $value ? $value : 'invalid';
}

/** Boundaries are inclusive at start and exclusive at end, independent of WP-Cron. */
function ab_test_block_run_status( $config, $timestamp = null ) {
	$start = $config['startUTC'] ?? '';
	$end   = $config['endUTC'] ?? '';
	$now   = gmdate( 'Y-m-d\TH:i', $timestamp ?? time() );
	if ( 'invalid' === $start || 'invalid' === $end || ( $end && $start && $end <= $start ) ) {
		return 'paused';
	}
	if ( 'ended' === ( $config['runState'] ?? '' ) || ( $end && $now >= $end ) ) {
		return 'ended';
	}
	if ( 'paused' === ( $config['runState'] ?? '' ) ) {
		return 'paused';
	}
	return $start && $now < $start ? 'scheduled' : 'running';
}

function ab_test_block_saved_choice( $config, $state ) {
	if ( 'manual' === $config['winnerMode'] ) {
		return $config['manualWinner'];
	}
	return 'automatic' === $config['winnerMode'] && $config['lockWinnerAfterSelection'] && $state['metric'] === $config['automaticMetric'] && 'winner-locked' === $state['status']
		? $state['winner'] : null;
}

function ab_test_block_post_runs( $post ) {
	if ( ! has_block( 'abtest-block/test', $post ) ) {
		return array();
	}
	return array_column( ab_test_block_collect_experiment_attributes_in_blocks( parse_blocks( $post->post_content ) ), null, 'blockInstanceId' );
}

/** Do not snapshot on editor actions. An undo or discarded edit must not archive a live run. */
function ab_test_block_archive_removed( $post_id, $after, $before ) {
	if ( 'revision' === $after->post_type || $before->post_content === $after->post_content ||
		! has_block( 'abtest-block/test', $before ) ) {
		return;
	}
	$removed = array_diff_key( ab_test_block_post_runs( $before ), ab_test_block_post_runs( $after ) );
	if ( ! $removed ) {
		return;
	}
	$history = get_post_meta( $post_id, '_ab_test_block_history', true );
	$history = is_array( $history ) ? $history : array();
	foreach ( $removed as $id => $config ) {
		$state = ab_test_block_get_winner_state( $post_id, $id, $config['variantCount'] );
		// Keep labels and the saved choice. Counts already live in the daily table.
		$history[ $id ] = array(
			'blockInstanceId' => $config['blockInstanceId'],
			'experimentId'    => $config['experimentId'],
			'experimentLabel' => $config['experimentLabel'],
			'variantCount'    => $config['variantCount'],
			'goalKey'         => $config['goalKey'],
			'productId'       => $config['productId'],
			'deviceTarget'    => $config['deviceTarget'],
			'loginTarget'     => $config['loginTarget'],
			'utmSource'       => $config['utmSource'],
			'referrerHost'    => $config['referrerHost'],
			'automaticMetric' => $config['automaticMetric'],
			'winner'          => ab_test_block_saved_choice( $config, $state ),
			'startUTC'        => $config['startUTC'],
			'endUTC'          => $config['endUTC'],
			'archivedAt'      => time(),
		);
	}
	update_post_meta( $post_id, '_ab_test_block_history', wp_slash( $history ) );
}
add_action( 'post_updated', 'ab_test_block_archive_removed', 10, 3 );

/**
 * Carry the explicit choice with the editor save. A selected variant can differ
 * from the last delivery rule. No editor request is made just to open a modal.
 */
function ab_test_block_register_choices() {
	// The editor serializes the whole experiment, including unsaved edits.
	// Keep markup out of the public post, REST view context and site dashboard.
	register_meta(
		'post',
		'_ab_test_block_backups',
		array(
			'type' => 'object',
			'single' => true,
			'auth_callback' => static function ( $allowed, $key, $post_id ) {
				return current_user_can( 'edit_post', $post_id );
			},
			'sanitize_callback' => static function ( $items ) {
				$clean = array();
				foreach ( (array) $items as $id => $item ) {
					if ( ! is_array( $item ) || empty( $item['original'] ) || empty( $item['published'] ) ||
						! has_block( 'abtest-block/test', $item['original'] ) ) {
						continue;
					}
					$clean[ sanitize_key( $id ) ]['path'] = sanitize_text_field( $item['path'] ?? '' );
					foreach ( array( 'original', 'published' ) as $key ) {
						$clean[ sanitize_key( $id ) ][ $key ] = current_user_can( 'unfiltered_html' )
							? (string) $item[ $key ] : wp_kses_post( $item[ $key ] );
					}
				}
				return $clean;
			},
			'show_in_rest' => array(
				'schema' => array(
					'type' => 'object',
					'context' => array( 'edit' ),
					'additionalProperties' => array(
						'type' => 'object',
						'properties' => array(
							'original' => array( 'type' => 'string' ),
							'published' => array( 'type' => 'string' ),
							'path' => array( 'type' => 'string' ),
						),
						'additionalProperties' => false,
					),
				),
			),
		)
	);

	register_meta(
		'post',
		'_ab_test_block_applied',
		array(
			'type'          => 'object',
			'single'        => true,
			'auth_callback' => static function ( $allowed, $key, $post_id ) {
				return current_user_can( 'edit_post', $post_id );
			},
			'show_in_rest'  => array(
				'schema' => array(
					'type'                 => 'object',
					'context'              => array( 'edit' ),
					'additionalProperties' => array( 'type' => 'string', 'enum' => array( 'a', 'b', 'c' ) ),
				),
			),
		)
	);
}
add_action( 'init', 'ab_test_block_register_choices' );

function ab_test_block_apply_choices( $meta_id, $post_id, $key, $choices ) {
	if ( '_ab_test_block_applied' !== $key || ! is_array( $choices ) ) {
		return;
	}
	$history = get_post_meta( $post_id, '_ab_test_block_history', true );
	if ( is_array( $history ) ) {
		$live = ab_test_block_post_runs( get_post( $post_id ) );
		foreach ( $choices as $instance => $choice ) {
			if ( isset( $history[ $instance ] ) && ! isset( $live[ $instance ] ) &&
				ab_test_block_sanitize_variant_key( $choice, $history[ $instance ]['variantCount'] ) ) {
				$history[ $instance ]['winner'] = $choice;
			}
		}
		update_post_meta( $post_id, '_ab_test_block_history', wp_slash( $history ) );
	}
	delete_post_meta( $post_id, $key );
}
add_action( 'added_post_meta', 'ab_test_block_apply_choices', 10, 4 );
add_action( 'updated_post_meta', 'ab_test_block_apply_choices', 10, 4 );
