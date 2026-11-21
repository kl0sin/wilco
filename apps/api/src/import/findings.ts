export type MappedField = 'status' | 'resolution' | 'type' | 'priority' | 'size' | 'person';
export type Finding =
  | { kind: 'mapped'; field: MappedField }
  | { kind: 'unmapped'; field: MappedField; value: string }
  | { kind: 'ignored_field' | 'display_only' | 'replay_mismatch' | 'cut'; field: string }
  | {
      kind:
        | 'description_text'
        | 'missing_author'
        | 'before_created'
        | 'same_instant'
        | 'parent_skipped'
        | 'long_description'
        | 'issue_changed_since_first_import';
    }
  | { kind: 'unknown_adf_node'; value: string }
  | { kind: 'skipped_issue' | 'placeholder' | 'ambiguous_person' | 'app_account'; value: string };
