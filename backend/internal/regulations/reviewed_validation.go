package regulations

// Charge both the typed request and the retained review records before
// hashing the manifest or allocating interval events.
func reviewBudget(m ReviewManifest, hasReview bool) (workBudget, bool) {
	budget := workBudget{maxWindows, maxRules, maxReferences}
	if !budget.take(len(m.Rules), len(m.Rules), len(m.Rules)) ||
		!budget.take(len(m.Permits.Facts), 0, len(m.Permits.Evidence)) ||
		m.Timezone != nil && len(m.Timezone.Data) > maxTimezoneBytes {
		return workBudget{}, false
	}
	for _, fact := range m.Permits.Facts {
		if !budget.take(0, 0, len(fact.Evidence)) {
			return workBudget{}, false
		}
	}
	if c := m.Calendar; c != nil {
		if len(c.Days) > maxCalendarEntries || len(c.Exceptions) > maxCalendarEntries-len(c.Days) {
			return workBudget{}, false
		}
		for _, exception := range c.Exceptions {
			if !budget.take(0, 0, len(exception.Evidence)) {
				return workBudget{}, false
			}
		}
	}
	reserved := workBudget{windows: budget.windows, references: budget.references}
	if !budget.take(0, 0, len(m.Vehicle.Evidence)) {
		return workBudget{}, false
	}
	for _, n := range [...]int{len(m.Coverage), len(m.Exclusions), len(m.Exemptions), len(m.Precedence)} {
		if !budget.take(n, 0, n) {
			return workBudget{}, false
		}
	}
	for _, exclusion := range m.Exclusions {
		if exclusion.Disposition != nil && !budget.take(0, 0, 1) {
			return workBudget{}, false
		}
	}
	if hasReview && !budget.take(0, 0, 1) {
		return workBudget{}, false
	}
	reserved.windows -= budget.windows
	reserved.references -= budget.references
	return reserved, true
}

func (q Qualifiers) valid() bool {
	return q.Permit == (PermitKey{}) || q.Permit.exact()
}

func validateReviewManifest(m ReviewManifest) bool {
	if m.Version == "" || m.ReviewAuthority == "" || !m.Target.exact() ||
		!validRefs(m.Vehicle.Evidence, m.Vehicle.Class != "") {
		return false
	}
	sources := make(map[EvidenceRef]ReviewedEvidence)
	register := func(e ReviewedEvidence) bool {
		if e.Ref == "" || e.Dataset == "" || e.Batch == "" || e.Locator == "" ||
			e.ArtifactSHA256 == ([32]byte{}) || e.MaxAge < 0 {
			return false
		}
		e.ObservedAt, e.SourceAsOf = e.ObservedAt.UTC(), e.SourceAsOf.UTC()
		if previous, exists := sources[e.Ref]; exists && previous != e {
			return false
		}
		sources[e.Ref] = e
		return true
	}
	rules := make(map[RuleID]ReviewedRule, len(m.Rules))
	for _, rule := range m.Rules {
		if rule.ID == "" || !rule.Target.exact() || !sameOrientedCurb(rule.Target, m.Target) ||
			(rule.Absolute == nil) == (rule.Civil == nil) || !rule.Conditions.valid() ||
			rule.Authority != rule.Evidence.Issuer || !register(rule.Evidence) {
			return false
		}
		if _, exists := rules[rule.ID]; exists {
			return false
		}
		rules[rule.ID] = rule
	}
	restriction := func(id RuleID) bool {
		rule, exists := rules[id]
		return exists && rule.Target == m.Target && rule.Effect != Permission
	}
	for _, coverage := range m.Coverage {
		allowed := PermissionLayers
		if coverage.Restriction != "" {
			if !restriction(coverage.Restriction) {
				return false
			}
			allowed = RestrictionLayers
		}
		if coverage.Layers == 0 || coverage.Layers & ^allowed != 0 || !coverage.Window.valid() ||
			coverage.Evidence.Issuer != m.ReviewAuthority || !register(coverage.Evidence) {
			return false
		}
	}
	for _, exclusion := range m.Exclusions {
		if exclusion.Kind > PotentialOverride || exclusion.Window != nil && !exclusion.Window.valid() ||
			exclusion.Restriction != "" && (exclusion.Kind == PotentialRestriction || !restriction(exclusion.Restriction)) ||
			!register(exclusion.Source) || (exclusion.OtherTarget == nil) != (exclusion.Disposition == nil) {
			return false
		}
		if exclusion.Disposition != nil && (!exclusion.OtherTarget.exact() || *exclusion.OtherTarget == m.Target ||
			exclusion.Disposition.Issuer != m.ReviewAuthority || !register(*exclusion.Disposition)) {
			return false
		}
	}
	for _, exemption := range m.Exemptions {
		if !restriction(exemption.Restriction) || exemption.Target != m.Target ||
			!exemption.Window.valid() || !exemption.Conditions.valid() ||
			exemption.Evidence.Issuer != rules[exemption.Restriction].Authority ||
			exemption.Evidence.Issuer == "" || !register(exemption.Evidence) {
			return false
		}
	}
	edges := make(map[RuleID][]RuleID)
	for _, edge := range m.Precedence {
		winner, loser := rules[edge.Winner], rules[edge.Loser]
		if edge.Winner == edge.Loser || edge.Target != m.Target ||
			winner.Target != edge.Target || loser.Target != edge.Target || !edge.Window.valid() ||
			!edge.Conditions.valid() || winner.Authority == "" || loser.Authority == "" ||
			edge.WinnerAuthority != winner.Authority || edge.LoserAuthority != loser.Authority ||
			(winner.Effect == Permission) == (loser.Effect == Permission) ||
			edge.Evidence.Issuer != m.ReviewAuthority || !register(edge.Evidence) {
			return false
		}
		edges[edge.Winner] = append(edges[edge.Winner], edge.Loser)
	}
	return acyclicPrecedence(edges)
}

func acyclicPrecedence(edges map[RuleID][]RuleID) bool {
	const (
		visiting = 1
		visited  = 2
	)
	state := make(map[RuleID]int, len(edges))
	var visit func(RuleID) bool
	visit = func(rule RuleID) bool {
		switch state[rule] {
		case visiting:
			return false
		case visited:
			return true
		}
		state[rule] = visiting
		for _, target := range edges[rule] {
			if !visit(target) {
				return false
			}
		}
		state[rule] = visited
		return true
	}
	for rule := range edges {
		if !visit(rule) {
			return false
		}
	}
	return true
}
