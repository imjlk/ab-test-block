<?php
/**
 * Read-only WP-CLI commands and experiment index.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) {
	exit;
}

WP_CLI::add_hook( 'after_wp_load', 'ab_test_block_register_cli_commands' );

function ab_test_block_get_recent_authored_summary_transient_key( $experiment_id, $limit ) {
	return 'abtb_authored_' . md5( (string) $experiment_id . ':' . (int) $limit );
}

function ab_test_block_get_experiment_index_transient_key( $limit ) {
	return sprintf(
		'abtb_experiment_index_%d',
		max( 1, min( 200, (int) $limit ) )
	);
}

function ab_test_block_get_recent_authored_experiment_summary( $experiment_id, $limit = 25 ) {
	global $wpdb;

	$transient_key = ab_test_block_get_recent_authored_summary_transient_key( $experiment_id, $limit );
	$cached        = get_transient( $transient_key );

	if ( is_array( $cached ) ) {
		return $cached;
	}

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- This read-mostly authored summary uses a short-lived transient wrapper.
	$post_ids = $wpdb->get_col(
		$wpdb->prepare(
			'SELECT ID
			FROM %i
			WHERE post_content LIKE %s
				AND post_status NOT IN ( \'auto-draft\', \'trash\' )
			ORDER BY post_modified_gmt DESC, ID DESC
			LIMIT %d',
			$wpdb->posts,
			'%' . $wpdb->esc_like( (string) $experiment_id ) . '%',
			max( 1, min( 100, (int) $limit ) )
		)
	);

	$summary = array(
		'attributes'          => null,
		'blockInstanceCount'  => 0,
		'postCount'           => 0,
		'postId'              => 0,
		'updatedAt'           => null,
	);

	foreach ( $post_ids as $post_id ) {
		$post = get_post( (int) $post_id );

		if ( ! $post instanceof WP_Post || '' === (string) $post->post_content ) {
			continue;
		}

		$matches = ab_test_block_collect_experiment_attributes_in_blocks(
			parse_blocks( $post->post_content ),
			$experiment_id
		);

		if ( empty( $matches ) ) {
			continue;
		}

		if ( ! is_array( $summary['attributes'] ) ) {
			$summary['attributes'] = $matches[0];
			$summary['postId']     = (int) $post_id;
		}

		$summary['blockInstanceCount'] += count( $matches );
		$summary['postCount']          += 1;

		$updated_at = ab_test_block_normalize_stats_updated_at( (string) $post->post_modified_gmt );
		if ( ! empty( $updated_at ) && ( empty( $summary['updatedAt'] ) || $updated_at > $summary['updatedAt'] ) ) {
			$summary['updatedAt'] = $updated_at;
		}
	}

	if ( $summary['postCount'] > 0 ) {
		set_transient( $transient_key, $summary, MINUTE_IN_SECONDS );

		return $summary;
	}

	return null;
}

function ab_test_block_find_recent_experiment_attributes( $experiment_id, $limit = 25 ) {
	$summary = ab_test_block_get_recent_authored_experiment_summary( $experiment_id, $limit );

	if ( ! is_array( $summary ) || ! is_array( $summary['attributes'] ) ) {
		return null;
	}

	$attributes           = $summary['attributes'];
	$attributes['postId'] = (int) $summary['postId'];

	return $attributes;
}

function ab_test_block_get_instance_reference_from_stats( $post_id, $block_instance_id ) {
	global $wpdb;

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Reference lookup must follow current stats truth.
	$row        = $wpdb->get_row(
		$wpdb->prepare(
			'SELECT
				experiment_id,
				MAX( CASE WHEN variant_key = \'c\' THEN 1 ELSE 0 END ) AS has_variant_c
			FROM %i
			WHERE post_id = %d
				AND block_instance_id = %s
			GROUP BY experiment_id
			ORDER BY MAX(updated_at) DESC
			LIMIT 1',
			ab_test_block_get_stats_table_name(),
			(int) $post_id,
			(string) $block_instance_id
		),
		ARRAY_A
	);

	if ( ! is_array( $row ) ) {
		return null;
	}

	return array(
		'experimentId' => (string) $row['experiment_id'],
		'variantCount' => ! empty( $row['has_variant_c'] ) ? 3 : 2,
	);
}

function ab_test_block_get_experiment_reference_from_stats( $experiment_id ) {
	global $wpdb;

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Reference lookup must follow current stats truth.
	$row        = $wpdb->get_row(
		$wpdb->prepare(
			'SELECT post_id, block_instance_id
			FROM %i
			WHERE experiment_id = %s
			ORDER BY updated_at DESC, id DESC
			LIMIT 1',
			ab_test_block_get_stats_table_name(),
			(string) $experiment_id
		),
		ARRAY_A
	);

	if ( ! is_array( $row ) ) {
		return null;
	}

	return array(
		'blockInstanceId' => (string) $row['block_instance_id'],
		'postId'          => (int) $row['post_id'],
	);
}

function ab_test_block_get_experiment_index( $limit = 20 ) {
	global $wpdb;

	$normalized_limit = max( 1, min( 200, (int) $limit ) );
	$transient_key    = ab_test_block_get_experiment_index_transient_key( $normalized_limit );
	$cached           = get_transient( $transient_key );

	if ( is_array( $cached ) ) {
		return $cached;
	}

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- This read-mostly index uses a short-lived transient wrapper.
	$rows  = $wpdb->get_results(
		$wpdb->prepare(
			'SELECT
				experiment_id,
				COUNT(DISTINCT post_id) AS post_count,
				COUNT(DISTINCT CONCAT(post_id, \':\', block_instance_id)) AS block_instance_count,
				MAX(updated_at) AS updated_at
			FROM %i
			GROUP BY experiment_id
			ORDER BY MAX(updated_at) DESC
			LIMIT %d',
			ab_test_block_get_stats_table_name(),
			$normalized_limit
		),
		ARRAY_A
	);
	$items      = array();

	foreach ( $rows as $row ) {
		$reference  = ab_test_block_get_experiment_reference_from_stats( $row['experiment_id'] );
		$attributes = is_array( $reference )
			? ab_test_block_get_post_experiment_attributes(
				$reference['postId'],
				$row['experiment_id'],
				$reference['blockInstanceId']
			)
			: null;

		$items[] = array(
			'block_instance_count' => max( 0, (int) ( $row['block_instance_count'] ?? 0 ) ),
			'experiment_id'        => (string) $row['experiment_id'],
			'experiment_label'     => is_array( $attributes ) ? (string) $attributes['experimentLabel'] : '',
			'post_count'           => max( 0, (int) ( $row['post_count'] ?? 0 ) ),
			'updated_at'           => ab_test_block_normalize_stats_updated_at( $row['updated_at'] ?? null ),
		);
	}

	set_transient( $transient_key, $items, MINUTE_IN_SECONDS );

	return $items;
}

function ab_test_block_cli_print_json( $value ) {
	if ( ! class_exists( 'WP_CLI' ) ) {
		return;
	}

	WP_CLI::line( wp_json_encode( $value, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) );
}

function ab_test_block_cli_format_timestamp( $value ) {
	return ! empty( $value ) ? gmdate( 'Y-m-d H:i:s', (int) $value ) . ' UTC' : '';
}

function ab_test_block_get_winner_reason_summary( $attributes, $state ) {
	$variant_count = isset( $attributes['variantCount'] ) ? (int) $attributes['variantCount'] : 2;
	$winner_mode   = isset( $attributes['winnerMode'] ) ? (string) $attributes['winnerMode'] : 'off';
	$manual_winner = ab_test_block_sanitize_variant_key( $attributes['manualWinner'] ?? null, $variant_count );
	$winner        = ab_test_block_sanitize_variant_key( $state['winner'] ?? null, $variant_count );
	$reason_code   = isset( $state['reasonCode'] ) ? (string) $state['reasonCode'] : 'insufficient-data';

	if ( 'manual' === $winner_mode && $manual_winner ) {
		return sprintf( 'Manual winner is in use: Variant %s', strtoupper( $manual_winner ) );
	}

	if ( 'off' === $winner_mode ) {
		return 'Automatic winner is off';
	}

	if ( ( $attributes['automaticMetric'] ?? 'ctr' ) !== ( $state['metric'] ?? 'ctr' ) ) {
		return 'Awaiting evaluation with the selected metric';
	}
	$rate = 'conversion' === ( $attributes['automaticMetric'] ?? 'ctr' ) ? 'Conversion rate' : 'CTR';

	if ( 'locked' === $reason_code && $winner ) {
		return sprintf( 'Winner locked to Variant %s', strtoupper( $winner ) );
	}

	if ( 'candidate' === $reason_code && $winner ) {
		return sprintf( 'Automatic winner candidate: Variant %s', strtoupper( $winner ) );
	}

	switch ( $reason_code ) {
		case 'off':
			return 'Automatic winner is off';
		case 'manual':
			return 'Manual winner is in use';
		case 'minimum-days':
			return 'More active UTC days are required';
		case 'allocation':
			return 'Check the traffic split before choosing a winner';
		case 'overlap':
			return $rate . ' intervals overlap';
		case 'invalid-data':
			return 'Recorded actions exceed measured impressions';
		case 'thresholds-not-met':
			return 'No winner yet: minimum data not met';
		case 'tie':
			return $rate . ' is tied';
		case 'insufficient-data':
		default:
			return 'No winner yet: not enough data';
	}
}

function ab_test_block_get_current_winner_value( $attributes, $state ) {
	$variant_count = isset( $attributes['variantCount'] ) ? (int) $attributes['variantCount'] : 2;
	$winner_mode   = isset( $attributes['winnerMode'] ) ? (string) $attributes['winnerMode'] : 'off';

	if ( 'manual' === $winner_mode ) {
		return ab_test_block_sanitize_variant_key( $attributes['manualWinner'] ?? null, $variant_count );
	}

	return 'automatic' === $winner_mode && ( $attributes['automaticMetric'] ?? 'ctr' ) === ( $state['metric'] ?? 'ctr' ) && ! empty( $attributes['lockWinnerAfterSelection'] ) && 'winner-locked' === ( $state['status'] ?? '' ) ? ab_test_block_sanitize_variant_key( $state['winner'] ?? null, $variant_count ) : null;
}

function ab_test_block_get_variant_progress_rows( $variants, $attributes ) {
	$field = ab_test_block_success_field( $attributes );
	$minimum = 'conversions' === $field ? ( $attributes['minimumConversionsPerVariant'] ?? 1 ) : ( $attributes['minimumClicksPerVariant'] ?? 1 );
	return array_map(
		static function ( $variant ) use ( $field, $attributes, $minimum ) {
			$impressions = $variant['impressions'];
			$count = $variant[ $field ];
			$variant['conversionRate'] = $impressions && $variant['conversions'] <= $impressions ? $variant['conversions'] / $impressions : null;
			$variant['eligible'] = $impressions >= max( 1, $attributes['minimumImpressionsPerVariant'] ?? 100 ) &&
				$count >= $minimum && $count <= $impressions && $variant['activeDays'] >= ( $attributes['minimumActiveDays'] ?? 3 );
			return $variant;
		},
		$variants
	);
}

function ab_test_block_cli_get_instance_context( $post_id, $block_instance_id ) {
	$attributes = ab_test_block_get_post_experiment_attributes(
		(int) $post_id,
		null,
		(string) $block_instance_id
	);

	if ( is_array( $attributes ) ) {
		return $attributes;
	}

	$reference = ab_test_block_get_instance_reference_from_stats(
		(int) $post_id,
		(string) $block_instance_id
	);

	if ( ! is_array( $reference ) ) {
		return null;
	}

	return array(
		'blockInstanceId'      => (string) $block_instance_id,
		'evaluationWindowDays' => 14,
		'experimentId'         => (string) $reference['experimentId'],
		'experimentLabel'      => '',
		'variantCount'         => (int) $reference['variantCount'],
	);
}

function ab_test_block_cli_get_experiment_context( $experiment_id ) {
	$reference = ab_test_block_get_experiment_reference_from_stats( $experiment_id );

	if ( ! is_array( $reference ) ) {
		$authored_summary = ab_test_block_get_recent_authored_experiment_summary( $experiment_id );

		if ( is_array( $authored_summary ) && is_array( $authored_summary['attributes'] ) ) {
			$attributes           = $authored_summary['attributes'];
			$attributes['postId'] = (int) $authored_summary['postId'];
			return $attributes;
		}

		return null;
	}

	$attributes = ab_test_block_get_post_experiment_attributes(
		(int) $reference['postId'],
		(string) $experiment_id,
		(string) $reference['blockInstanceId']
	);

	if ( is_array( $attributes ) ) {
		$attributes['postId'] = (int) $reference['postId'];
		return $attributes;
	}

	return array(
		'blockInstanceId'      => (string) $reference['blockInstanceId'],
		'evaluationWindowDays' => 14,
		'experimentId'         => (string) $experiment_id,
		'experimentLabel'      => '',
		'postId'               => (int) $reference['postId'],
		'variantCount'         => 2,
	);
}

if ( class_exists( 'WP_CLI_Command' ) ) {
	/**
	 * Read-only operational commands for the WPTypia A/B Test Block plugin.
	 */
	class Ab_Test_Block_CLI_Command extends WP_CLI_Command {
		/**
		 * List tracked experiments.
		 *
		 * ## OPTIONS
		 *
		 * [--format=<format>]
		 * : Output format.
		 * ---
		 * default: table
		 * options:
		 *   - table
		 *   - json
		 * ---
		 *
		 * [--limit=<limit>]
		 * : Maximum number of experiments to show.
		 * ---
		 * default: 20
		 * ---
		 */
		public function experiments( $args, $assoc_args ) {
			$format = isset( $assoc_args['format'] ) ? (string) $assoc_args['format'] : 'table';
			$items  = ab_test_block_get_experiment_index( (int) ( $assoc_args['limit'] ?? 20 ) );

			if ( 'json' === $format ) {
				ab_test_block_cli_print_json( $items );
				return;
			}

			if ( empty( $items ) ) {
				WP_CLI::log( 'No tracked experiments found.' );
				return;
			}

			$rows = array_map(
				static function( $item ) {
					return array(
						'block_instance_count' => (int) $item['block_instance_count'],
						'experiment_id'        => (string) $item['experiment_id'],
						'experiment_label'     => (string) $item['experiment_label'],
						'post_count'           => (int) $item['post_count'],
						'updated_at'           => ab_test_block_cli_format_timestamp( $item['updated_at'] ),
					);
				},
				$items
			);

			WP_CLI\Utils\format_items(
				'table',
				$rows,
				array( 'experiment_id', 'experiment_label', 'post_count', 'block_instance_count', 'updated_at' )
			);
		}

		/**
		 * Show stats for one block instance or one shared experiment.
		 *
		 * ## OPTIONS
		 *
		 * [--post=<post-id>]
		 * : Post ID for a single block instance lookup.
		 *
		 * [--block-instance=<block-instance-id>]
		 * : Block instance ID for a single block instance lookup.
		 *
		 * [--experiment=<experiment-id>]
		 * : Experiment ID for a shared aggregate lookup.
		 *
		 * [--format=<format>]
		 * : Output format.
		 * ---
		 * default: table
		 * options:
		 *   - table
		 *   - json
		 * ---
		 */
		public function stats( $args, $assoc_args ) {
			$format          = isset( $assoc_args['format'] ) ? (string) $assoc_args['format'] : 'table';
			$post_id         = isset( $assoc_args['post'] ) ? (int) $assoc_args['post'] : 0;
			$block_instance  = isset( $assoc_args['block-instance'] ) ? sanitize_key( (string) $assoc_args['block-instance'] ) : '';
			$experiment_id   = isset( $assoc_args['experiment'] ) ? sanitize_key( (string) $assoc_args['experiment'] ) : '';
			$context         = null;
			$scope           = '';

			if ( $post_id > 0 && '' !== $block_instance ) {
				$scope   = 'instance';
				$context = ab_test_block_cli_get_instance_context( $post_id, $block_instance );
			} elseif ( '' !== $experiment_id ) {
				$scope   = 'experiment';
				$context = ab_test_block_cli_get_experiment_context( $experiment_id );
			} else {
				WP_CLI::error( 'Provide either --post and --block-instance, or --experiment.' );
			}

			if ( ! is_array( $context ) ) {
				WP_CLI::error( 'Could not resolve the requested experiment context.' );
			}

			// This local-only maintenance command runs without a logged-in editor.
			if ( 'experiment' === $scope ) {
				$target = ab_test_block_get_experiment_scope(
					$context['experimentId'], $context['variantCount'], $context['evaluationWindowDays'], '__return_true'
				);
			} else {
				$target = ab_test_block_get_instance_scope(
					$post_id, $block_instance, $context['experimentId'], $context['variantCount'], $context['evaluationWindowDays']
				);
			}

			if ( 'json' === $format ) {
				ab_test_block_cli_print_json( $target );
				return;
			}

			WP_CLI::log( 'Scope: ' . $scope );
			WP_CLI::log( 'Experiment ID: ' . (string) $target['experimentId'] );
			if ( isset( $target['postId'] ) ) {
				WP_CLI::log( 'Post ID: ' . (int) $target['postId'] );
			}
			if ( isset( $target['blockInstanceId'] ) ) {
				WP_CLI::log( 'Block instance: ' . (string) $target['blockInstanceId'] );
			}
			if ( isset( $target['postCount'] ) ) {
				WP_CLI::log( 'Posts: ' . (int) $target['postCount'] );
			}
			if ( isset( $target['blockInstanceCount'] ) ) {
				WP_CLI::log( 'Block instances: ' . (int) $target['blockInstanceCount'] );
			}
			WP_CLI::log( 'Updated: ' . ab_test_block_cli_format_timestamp( $target['updatedAt'] ?? null ) );

			$rows = array_map(
				static function( $variant ) {
					return array(
						'clicks'      => (int) $variant['clicks'],
						'ctr'         => ! isset( $variant['ctr'] ) ? '—' : number_format_i18n( (float) $variant['ctr'] * 100, 1 ) . '%',
						'impressions' => (int) $variant['impressions'],
						'variant'     => strtoupper( (string) $variant['variantKey'] ),
					);
				},
				$target['variants']
			);

			WP_CLI\Utils\format_items( 'table', $rows, array( 'variant', 'impressions', 'clicks', 'ctr' ) );
		}

		/**
		 * Show stored winner state for one block instance.
		 *
		 * ## OPTIONS
		 *
		 * --post=<post-id>
		 * : Post ID that contains the block instance.
		 *
		 * --block-instance=<block-instance-id>
		 * : Block instance ID to inspect.
		 *
		 * [--format=<format>]
		 * : Output format.
		 * ---
		 * default: json
		 * options:
		 *   - json
		 * ---
		 */
		public function winner_state( $args, $assoc_args ) {
			$post_id        = isset( $assoc_args['post'] ) ? (int) $assoc_args['post'] : 0;
			$block_instance = isset( $assoc_args['block-instance'] ) ? sanitize_key( (string) $assoc_args['block-instance'] ) : '';
			$format         = isset( $assoc_args['format'] ) ? (string) $assoc_args['format'] : 'json';

			if ( $post_id <= 0 || '' === $block_instance ) {
				WP_CLI::error( 'Provide both --post and --block-instance.' );
			}

			if ( 'json' !== $format ) {
				WP_CLI::error( 'winner-state currently supports --format=json only.' );
			}

			$context = ab_test_block_cli_get_instance_context( $post_id, $block_instance );
			if ( ! is_array( $context ) ) {
				WP_CLI::error( 'Could not resolve the requested block instance.' );
			}

			$state = ab_test_block_get_winner_state(
				$post_id,
				$block_instance,
				(int) $context['variantCount'],
				(int) $context['evaluationWindowDays']
			);
			$variants = ab_test_block_get_variant_aggregates(
				$post_id,
				$block_instance,
				(int) $context['variantCount'],
				(int) $context['evaluationWindowDays']
			);

			ab_test_block_cli_print_json(
				array(
					'blockInstanceId' => (string) $block_instance,
					'currentWinner'   => ab_test_block_get_current_winner_value( $context, $state ),
					'experimentId'    => (string) $context['experimentId'],
					'mode'            => (string) ( $context['winnerMode'] ?? 'off' ),
					'postId'          => (int) $post_id,
					'reasonSummary'   => ab_test_block_get_winner_reason_summary( $context, $state ),
					'state'           => $state,
					'thresholds'      => array(
						'evaluationWindowDays'       => (int) ( $context['evaluationWindowDays'] ?? 14 ),
						'minimumActiveDays'          => (int) ( $context['minimumActiveDays'] ?? 3 ),
						'automaticMetric'            => $context['automaticMetric'] ?? 'ctr',
						'minimumConversionsPerVariant' => (int) ( $context['minimumConversionsPerVariant'] ?? 1 ),
						'minimumClicksPerVariant'    => (int) ( $context['minimumClicksPerVariant'] ?? 1 ),
						'minimumImpressionsPerVariant' => (int) ( $context['minimumImpressionsPerVariant'] ?? 100 ),
					),
					'variantProgress' => ab_test_block_get_variant_progress_rows( $variants, $context ),
				)
			);
		}
	}
}

function ab_test_block_register_cli_commands() {
	if ( ! function_exists( 'ab_test_block_get_stats_table_name' ) || ! class_exists( 'Ab_Test_Block_CLI_Command' ) ) {
		return;
	}

	$command = new Ab_Test_Block_CLI_Command();

	WP_CLI::add_command( 'abtest-block', $command );
	WP_CLI::add_command( 'abtest-block winner-state', array( $command, 'winner_state' ) );
}
