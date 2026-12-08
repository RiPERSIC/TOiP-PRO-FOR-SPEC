use toir_prof::domain::*;

const NOW: &str = "2026-08-01 09:00";

#[test]
fn consumption_updates_material_draft_in_the_same_persistable_snapshot() {
    // Arrange
    let mut state = workspace();
    state.save_work_order(valid_order(), NOW).unwrap();
    let order = state.work_orders[0].id.clone();
    state
        .save_material(Material {
            name: "Материал".into(),
            unit: "шт".into(),
            quantity: 100.0,
            price_kopecks: 100,
            ..Default::default()
        })
        .unwrap();
    state.drafts.material = state.materials[0].clone();
    let material = state.materials[0].id.clone();
    // Act
    state
        .consume_material(&order, &material, 20.0, NOW)
        .unwrap();
    let mut restored: State =
        serde_json::from_str(&serde_json::to_string(&state).unwrap()).unwrap();
    let mut edited = restored.drafts.material.clone();
    edited.name = "Новое название".into();
    restored.save_material(edited).unwrap();
    // Assert
    assert_eq!(restored.materials[0].quantity, 80.0);
    assert_eq!(restored.drafts.material.quantity, 80.0);
}

fn valid_order() -> WorkOrder {
    WorkOrder {
        equipment_id: "equipment-1".into(),
        description: "Заменить ремень привода".into(),
        planned_start: "2026-08-01 10:00".into(),
        planned_end: "2026-08-01 12:00".into(),
        kind: WorkOrderType::Current,
        priority: Priority::Medium,
        ..Default::default()
    }
}

fn workspace() -> State {
    let mut state = State::default();
    state.profile = Profile {
        name: "Мастер".into(),
        shop: "Цех 1".into(),
    };
    state.equipment.push(Equipment {
        id: "equipment-1".into(),
        inventory_number: "INV-1".into(),
        name: "Станок".into(),
        shop: "Цех 1".into(),
        ..Default::default()
    });
    state.brigades.push(Brigade {
        id: "brigade-1".into(),
        name: "Механики".into(),
        shop: "Цех 1".into(),
        available: true,
        ..Default::default()
    });
    state
}

mod downtime {
    use super::*;

    #[test]
    fn continuous_interval_returns_fifty_four_hours() {
        // Arrange
        let (start, end) = ("2026-08-01 10:00", "2026-08-03 16:00");
        // Act
        let hours = calculate_downtime_hours(start, end);
        // Assert
        assert_eq!(hours.unwrap(), 54.0);
    }

    #[test]
    fn same_day_fractional_and_equal_intervals_are_precise() {
        // Arrange
        let start = "2026-08-01 10:00";
        // Act
        let two_hours = calculate_downtime_hours(start, "2026-08-01 12:00");
        let half_hour = calculate_downtime_hours(start, "2026-08-01 10:30");
        let equal = calculate_downtime_hours(start, start);
        // Assert
        assert_eq!(two_hours.unwrap(), 2.0);
        assert_eq!(half_hour.unwrap(), 0.5);
        assert_eq!(equal.unwrap(), 0.0);
    }

    #[test]
    fn reversed_empty_and_impossible_dates_return_errors() {
        // Arrange
        let cases = [
            ("2026-08-02", "2026-08-01"),
            ("", "2026-08-01"),
            ("2026-02-30", "2026-03-01"),
            ("2026-08-01", "invalid"),
        ];
        // Act
        let results: Vec<_> = cases
            .iter()
            .map(|(start, end)| calculate_downtime_hours(start, end))
            .collect();
        // Assert
        assert!(results.iter().all(Result::is_err));
    }
}

mod validation {
    use super::*;

    #[test]
    fn all_required_fields_valid_returns_no_errors() {
        // Arrange
        let order = valid_order();
        // Act
        let errors = validate_work_order(&order, NOW);
        // Assert
        assert!(errors.is_empty(), "{errors:?}");
    }

    #[test]
    fn missing_equipment_description_and_emergency_cause_have_field_errors() {
        // Arrange
        let order = WorkOrder {
            equipment_id: String::new(),
            description: "  ".into(),
            kind: WorkOrderType::Emergency,
            ..valid_order()
        };
        // Act
        let errors = validate_work_order(&order, NOW);
        // Assert
        for field in ["equipment_id", "description", "cause"] {
            assert!(
                errors
                    .iter()
                    .any(|error| error.field == field && !error.message.is_empty())
            );
        }
    }

    #[test]
    fn unicode_description_limit_counts_characters_not_bytes() {
        // Arrange
        let mut order = valid_order();
        order.description = "Я".repeat(500);
        // Act
        let at_limit = validate_work_order(&order, NOW);
        order.description.push('Я');
        let over_limit = validate_work_order(&order, NOW);
        // Assert
        assert!(at_limit.is_empty());
        assert!(over_limit.iter().any(|e| e.field == "description"));
    }

    #[test]
    fn past_start_equal_or_reversed_end_and_invalid_dates_are_rejected() {
        // Arrange
        let cases = [
            ("2026-07-31 10:00", "2026-08-01 12:00", "planned_start"),
            ("2026-08-01 10:00", "2026-08-01 10:00", "planned_end"),
            ("2026-08-01 10:00", "2026-08-01 09:00", "planned_end"),
            ("bad", "2026-08-01 12:00", "planned_start"),
            ("2026-08-01 10:00", "2026-02-30 12:00", "planned_end"),
        ];
        // Act and Assert
        for (start, end, expected) in cases {
            let order = WorkOrder {
                planned_start: start.into(),
                planned_end: end.into(),
                ..valid_order()
            };
            assert!(
                validate_work_order(&order, NOW)
                    .iter()
                    .any(|e| e.field == expected)
            );
        }
    }
}

mod material_cost {
    use super::*;

    #[test]
    fn specification_materials_total_seven_thousand_three_hundred_rubles() {
        // Arrange: prices are integer kopecks.
        let materials = [
            MaterialCost {
                quantity: 4.0,
                price_kopecks: 85_000,
            },
            MaterialCost {
                quantity: 2.0,
                price_kopecks: 120_000,
            },
            MaterialCost {
                quantity: 10.0,
                price_kopecks: 15_000,
            },
        ];
        // Act
        let result = calculate_total_material_cost(&materials);
        // Assert
        assert_eq!(result.unwrap(), 730_000);
    }

    #[test]
    fn empty_list_zero_quantity_and_fractional_quantity_are_supported() {
        // Arrange
        let zero = [MaterialCost {
            quantity: 0.0,
            price_kopecks: 1_000,
        }];
        let fractional = [MaterialCost {
            quantity: 1.25,
            price_kopecks: 101,
        }];
        // Act
        let empty_result = calculate_total_material_cost(&[]);
        let zero_result = calculate_total_material_cost(&zero);
        let fractional_result = calculate_total_material_cost(&fractional);
        // Assert
        assert_eq!(empty_result.unwrap(), 0);
        assert_eq!(zero_result.unwrap(), 0);
        assert_eq!(fractional_result.unwrap(), 126);
    }

    #[test]
    fn negative_nonfinite_and_overflow_values_are_rejected() {
        // Arrange
        let cases = [
            MaterialCost {
                quantity: -1.0,
                price_kopecks: 10,
            },
            MaterialCost {
                quantity: 1.0,
                price_kopecks: -10,
            },
            MaterialCost {
                quantity: f64::NAN,
                price_kopecks: 10,
            },
            MaterialCost {
                quantity: f64::INFINITY,
                price_kopecks: 10,
            },
            MaterialCost {
                quantity: f64::MAX,
                price_kopecks: i64::MAX,
            },
        ];
        // Act
        let results: Vec<_> = cases
            .iter()
            .map(|value| calculate_total_material_cost(&[*value]))
            .collect();
        // Assert
        assert!(results.iter().all(Result::is_err));
    }
}

mod lifecycle {
    use super::*;

    #[test]
    fn overdue_schedule_order_can_be_edited_without_changing_its_dates() {
        // Arrange
        let mut state = workspace();
        state.schedules.push(Schedule {
            id: "overdue-schedule".into(),
            equipment_id: "equipment-1".into(),
            shop: "Цех 1".into(),
            maintenance_type: "ТО-1".into(),
            planned_start: "2026-07-30 10:00".into(),
            planned_end: "2026-07-30 12:00".into(),
            ..Default::default()
        });
        state.create_from_schedule("overdue-schedule", NOW).unwrap();
        let mut edited = state.work_orders[0].clone();
        edited.description = "Уточнённое описание планового ТО".into();
        // Act
        let ui_errors = validate_work_order(&edited, validation_baseline(&state.work_orders[0]));
        let result = state.save_work_order(edited, "2026-08-02 09:00");
        // Assert
        assert!(ui_errors.is_empty());
        assert!(result.is_ok(), "{result:?}");
        assert_eq!(state.work_orders[0].planned_start, "2026-07-30 10:00");
        assert_eq!(state.work_orders[0].planned_end, "2026-07-30 12:00");
        assert_eq!(state.work_orders[0].created_at, NOW);
        assert_eq!(
            state.work_orders[0].description,
            "Уточнённое описание планового ТО"
        );
    }

    #[test]
    fn editing_overdue_order_still_rejects_reversed_dates_and_earlier_start() {
        // Arrange
        let stored = WorkOrder {
            id: "overdue-order".into(),
            created_at: NOW.into(),
            planned_start: "2026-07-30 10:00".into(),
            planned_end: "2026-07-30 12:00".into(),
            ..valid_order()
        };
        let mut reversed = stored.clone();
        reversed.planned_end = "2026-07-30 09:00".into();
        let mut earlier = stored.clone();
        earlier.planned_start = "2026-07-29 10:00".into();
        // Act
        let reversed_errors = validate_work_order(&reversed, validation_baseline(&stored));
        let earlier_errors = validate_work_order(&earlier, validation_baseline(&stored));
        // Assert
        assert!(reversed_errors.iter().any(|e| e.field == "planned_end"));
        assert!(earlier_errors.iter().any(|e| e.field == "planned_start"));
        let normal = WorkOrder {
            created_at: NOW.into(),
            ..valid_order()
        };
        assert_eq!(validation_baseline(&normal), NOW);
    }

    #[test]
    fn consumption_draft_roundtrips_and_old_state_defaults_quantity_to_one() {
        // Arrange
        let mut state = State::default();
        state.drafts.consumption_order = "order-1".into();
        state.drafts.consumption_material = "material-1".into();
        state.drafts.consumption_quantity = 2.5;
        // Act
        let encoded = serde_json::to_string(&state).unwrap();
        let restored: State = serde_json::from_str(&encoded).unwrap();
        let old_drafts: Drafts = serde_json::from_str("{}").unwrap();
        // Assert
        assert_eq!(restored.drafts.consumption_order, "order-1");
        assert_eq!(restored.drafts.consumption_material, "material-1");
        assert_eq!(restored.drafts.consumption_quantity, 2.5);
        assert_eq!(old_drafts.consumption_quantity, 1.0);
    }

    #[test]
    fn new_workspace_contains_no_preloaded_business_records() {
        let state = State::default();
        assert!(
            state.equipment.is_empty()
                && state.work_orders.is_empty()
                && state.schedules.is_empty()
                && state.materials.is_empty()
                && state.brigades.is_empty()
        );
        assert!(state.settings.local_password_hash.is_empty());
    }

    #[test]
    fn emergency_order_is_created_then_assigned_without_skipping_to_completed() {
        // Arrange
        let mut state = workspace();
        let order = WorkOrder {
            kind: WorkOrderType::Emergency,
            priority: Priority::Critical,
            cause: "Обрыв ремня".into(),
            status: WorkOrderStatus::Completed,
            ..valid_order()
        };
        // Act
        state.save_work_order(order, NOW).unwrap();
        let id = state.work_orders[0].id.clone();
        assert_eq!(state.work_orders[0].status, WorkOrderStatus::Created);
        state.assign_brigade(&id, "brigade-1", NOW).unwrap();
        let close = state.close_work_order(&id, "2026-08-01 13:00");
        // Assert
        assert_eq!(state.work_orders[0].status, WorkOrderStatus::Assigned);
        assert!(close.is_err());
        assert_eq!(state.work_orders[0].number, "Z-2026-0001");
    }

    #[test]
    fn brigade_overlapping_intervals_conflict_but_touching_intervals_do_not() {
        // Arrange
        let mut state = workspace();
        state.save_work_order(valid_order(), NOW).unwrap();
        let first = state.work_orders[0].id.clone();
        state.assign_brigade(&first, "brigade-1", NOW).unwrap();
        state
            .save_work_order(
                WorkOrder {
                    planned_start: "2026-08-01 11:00".into(),
                    planned_end: "2026-08-01 13:00".into(),
                    ..valid_order()
                },
                NOW,
            )
            .unwrap();
        let second = state.work_orders[1].id.clone();
        // Act
        let conflict = state.assign_brigade(&second, "brigade-1", NOW);
        state.work_orders[1].planned_start = "2026-08-01 12:00".into();
        let touching = state.assign_brigade(&second, "brigade-1", NOW);
        // Assert
        assert!(conflict.is_err());
        assert!(touching.is_ok());
    }

    #[test]
    fn schedule_creates_one_order_preserves_overdue_dates_and_generates_next_after_acceptance() {
        // Arrange
        let mut state = workspace();
        state.schedules.push(Schedule {
            id: "schedule-1".into(),
            equipment_id: "equipment-1".into(),
            shop: "Цех 1".into(),
            maintenance_type: "ТО-1".into(),
            planned_start: "2026-07-30 10:00".into(),
            planned_end: "2026-07-30 12:00".into(),
            interval_days: 30,
            ..Default::default()
        });
        // Act
        let id = state.create_from_schedule("schedule-1", NOW).unwrap();
        let duplicate = state.create_from_schedule("schedule-1", NOW);
        assert!(duplicate.is_err());
        assert_eq!(state.work_orders[0].planned_start, "2026-07-30 10:00");
        assert_eq!(state.work_orders[0].created_at, NOW);
        // A separate fixture represents work completed by a brigade; master has no completion action.
        state.work_orders[0].status = WorkOrderStatus::Completed;
        state.work_orders[0].actual_start = "2026-08-01 10:00".into();
        state.work_orders[0].actual_end = "2026-08-01 12:00".into();
        state.work_orders[0].report = "Работы выполнены, ремень заменён".into();
        state.close_work_order(&id, "2026-08-01 13:00").unwrap();
        let repeated_close = state.close_work_order(&id, "2026-08-01 13:01");
        // Assert
        assert_eq!(state.work_orders[0].status, WorkOrderStatus::Closed);
        assert_eq!(state.schedules[0].status, ScheduleStatus::Completed);
        assert_eq!(state.schedules.len(), 2);
        assert_eq!(state.schedules[1].planned_start, "2026-08-31 12:00");
        assert!(state.schedules[1].work_order_id.is_empty());
        assert!(repeated_close.is_err());
    }

    #[test]
    fn insufficient_material_does_not_change_balance_or_order() {
        // Arrange
        let mut state = workspace();
        state.save_work_order(valid_order(), NOW).unwrap();
        let id = state.work_orders[0].id.clone();
        state.materials.push(Material {
            id: "material-1".into(),
            name: "Ремень".into(),
            unit: "шт".into(),
            shop: "Цех 1".into(),
            quantity: 2.0,
            price_kopecks: 120_000,
        });
        // Act
        let shortage = state.consume_material(&id, "material-1", 3.0, NOW);
        // Assert
        assert!(shortage.is_err());
        assert_eq!(state.materials[0].quantity, 2.0);
        assert!(state.work_orders[0].consumption.is_empty());
        // Act
        state.consume_material(&id, "material-1", 2.0, NOW).unwrap();
        // Assert
        assert_eq!(state.materials[0].quantity, 0.0);
        assert_eq!(state.work_orders[0].consumption[0].price_kopecks, 120_000);
    }

    #[test]
    fn cross_shop_records_and_linked_equipment_cannot_be_changed_or_deleted() {
        // Arrange
        let mut state = workspace();
        state.save_work_order(valid_order(), NOW).unwrap();
        // Act
        let linked_delete = state.delete_equipment("equipment-1");
        state.profile.shop = "Цех 2".into();
        let order_id = state.work_orders[0].id.clone();
        let foreign_cancel = state.cancel_work_order(&order_id, NOW);
        let foreign_create = state.save_work_order(valid_order(), NOW);
        // Assert
        assert!(linked_delete.is_err() && foreign_cancel.is_err() && foreign_create.is_err());
        assert_eq!(state.equipment.len(), 1);
        assert_eq!(state.work_orders[0].status, WorkOrderStatus::Created);
    }
}
