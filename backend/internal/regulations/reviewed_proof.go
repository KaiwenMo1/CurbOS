package regulations

import "time"

type Applicability uint8

const (
	ApplicabilityUnknown Applicability = iota
	NoMatch
	Match
)

func targetApplicability(actual, scope SyntheticTarget) Applicability {
	if !actual.exact() || !scope.exact() {
		return ApplicabilityUnknown
	}
	if actual != scope {
		return NoMatch
	}
	return Match
}

type reviewedProof struct {
	manifest ReviewManifest
	snapshot SyntheticSnapshot
	rules    map[RuleID]ReviewedRule
	assessAt time.Time
	record   *ReviewRecord
	reviewed bool
}

func newReviewedProof(m ReviewManifest, n CivilNormalization, review *ReviewRecord, assessAt time.Time) reviewedProof {
	rules := make(map[RuleID]ReviewedRule, len(m.Rules))
	for _, rule := range m.Rules {
		rules[rule.ID] = rule
	}
	return reviewedProof{m, n.Snapshot, rules, assessAt, review, review != nil && within(review.ValidAt, assessAt)}
}

type reviewedInterval struct {
	result        IntervalResult
	p             reviewedProof
	activePermits []bool
	citedPermits  []bool
	citeInventory bool
	permitMatches map[PermitKey]permitMatch
}

func (i *reviewedInterval) cite(refs ...EvidenceRef) {
	i.result.EvidenceRefs = append(i.result.EvidenceRefs, refs...)
}

func (i *reviewedInterval) reason(code ReasonCode, rule RuleID) {
	i.result.Reasons = append(i.result.Reasons, Reason{Code: code, Rule: rule})
}

func (i *reviewedInterval) permit(key PermitKey) permitMatch {
	if match, exists := i.permitMatches[key]; exists {
		return match
	}
	inventory := i.p.manifest.Permits
	if i.permitMatches == nil {
		i.permitMatches = make(map[PermitKey]permitMatch)
		i.citedPermits = make([]bool, len(inventory.Facts))
	}
	match := matchPermit(key, inventory, i.activePermits, i.citedPermits)
	i.citeInventory = i.citeInventory || match == permitMissing || match == permitUncertain && inventory.State == InventoryUnknown
	i.permitMatches[key] = match
	return match
}

func (i *reviewedInterval) applicability(q Qualifiers) (Applicability, ReasonCode) {
	vehicle := i.p.manifest.Vehicle
	if q.Vehicle != "" {
		i.cite(vehicle.Evidence...)
		if vehicle.Class != "" && vehicle.Class != q.Vehicle {
			return NoMatch, ""
		}
	}
	reason := ReasonCode("")
	if q.Permit != (PermitKey{}) {
		switch i.permit(q.Permit) {
		case permitMissing:
			return NoMatch, ""
		case permitUncertain:
			reason = PermitUnverified
		}
	}
	if q.Vehicle != "" && vehicle.Class == "" {
		reason = VehicleUnresolved
	}
	if reason != "" {
		return ApplicabilityUnknown, reason
	}
	return Match, ""
}

func (p reviewedProof) sourceIssue(e ReviewedEvidence, requiresObservation bool) ReasonCode {
	if !p.reviewed || e.Issuer == "" {
		return CoverageMissing
	}
	return e.issue(p.assessAt, requiresObservation)
}

func (p reviewedProof) prove(window Stay, active activeWindows) IntervalResult {
	i := reviewedInterval{
		result: IntervalResult{Window: window, Legal: Unknown}, p: p, activePermits: active[permitWindow],
	}
	if p.reviewed {
		i.cite(p.record.ID)
	}
	m := p.manifest
	review := active[reviewWindow]
	coverage := review[:len(m.Coverage)]
	review = review[len(m.Coverage):]
	exclusions := review[:len(m.Exclusions)]
	review = review[len(m.Exclusions):]
	exemptions := review[:len(m.Exemptions)]
	precedence := review[len(m.Exemptions):]

	var covered LegalLayers
	closed := make(map[RuleID]LegalLayers)
	for index, claim := range m.Coverage {
		if !coverage[index] {
			continue
		}
		i.cite(claim.Evidence.Ref)
		if issue := p.sourceIssue(claim.Evidence, false); issue != "" {
			i.reason(issue, claim.Restriction)
			continue
		}
		layers := claim.Layers
		if layers&TemporaryOrders != 0 {
			if issue := p.sourceIssue(claim.Evidence, true); issue != "" {
				layers &^= TemporaryOrders
				i.reason(issue, claim.Restriction)
			}
		}
		if claim.Restriction == "" {
			covered |= layers
		} else {
			closed[claim.Restriction] |= layers
		}
	}

	open := make(map[RuleID]bool)
	unresolved := false
	for index, exclusion := range m.Exclusions {
		if !exclusions[index] {
			continue
		}
		i.cite(exclusion.Source.Ref)
		if disposition := exclusion.Disposition; disposition != nil {
			i.cite(disposition.Ref)
			if issue := p.sourceIssue(*disposition, false); issue == "" {
				continue
			} else {
				i.reason(issue, exclusion.Restriction)
			}
		}
		unresolved = true
		if exclusion.Kind != PotentialRestriction {
			open[exclusion.Restriction] = true
		}
		if exclusion.Unsupported {
			i.reason(UnsupportedRule, exclusion.Restriction)
		}
	}

	waived, uncertainExemption := make(map[RuleID]bool), make(map[RuleID]bool)
	if len(m.Exemptions) > 0 {
		possible := p.activeRestrictions(active)
		for index, exemption := range m.Exemptions {
			if !exemptions[index] || !possible[exemption.Restriction] {
				continue
			}
			if match, _ := i.applicability(p.rules[exemption.Restriction].Conditions); match == NoMatch {
				continue
			}
			i.applyExemption(exemption, waived, uncertainExemption)
		}
	}

	for index, fact := range p.snapshot.Unresolved {
		if !active[unresolvedWindow][index] || fact.Target != m.Target || waived[fact.origin] {
			continue
		}
		if match, _ := i.applicability(p.rules[fact.origin].Conditions); match == NoMatch {
			continue
		}
		unresolved = true
		i.cite(fact.Evidence...)
		i.reason(fact.reason, fact.origin)
		if fact.Kind != PotentialRestriction {
			open[""] = true
		}
	}

	// Active civil fragments retain their logical rule ID. Precedence and
	// restriction-specific coverage address that ID across split fragments.
	effects := make(map[RuleID]ReasonCode)
	for index, fragment := range p.snapshot.Rules {
		if !active[ruleWindow][index] {
			continue
		}
		id := logicalRuleID(fragment)
		rule := p.rules[id]
		i.result.RuleRefs = append(i.result.RuleRefs, RuleReference{fragment.ID, fragment.Evidence, fragment.origin})
		i.cite(fragment.Evidence...)
		if targetApplicability(m.Target, rule.Target) == NoMatch {
			i.reason(SideMismatch, id)
			continue
		}
		match, reason := i.applicability(rule.Conditions)
		if match == NoMatch || waived[id] {
			continue
		}
		if issue := p.sourceIssue(rule.Evidence, rule.Temporary); issue != "" {
			reason = issue
		}
		if uncertainExemption[id] {
			reason = CoverageMissing
		}
		effect := ApplicableRestriction
		if rule.Effect == Permission {
			effect = ApplicablePermission
		} else if rule.Effect == PermitOnly {
			switch i.permit(rule.Permit) {
			case permitSatisfied:
				if reason == "" {
					continue
				}
			case permitUncertain:
				reason = PermitUnverified
			case permitMissing:
				effect = PermitRequired
			}
		}
		if reason != "" {
			i.reason(reason, id)
			unresolved = true
			if rule.Effect == Permission {
				open[""] = true
			}
			continue
		}
		effects[id] = effect
	}

	canProhibit := make(map[RuleID]bool)
	for rule, effect := range effects {
		if effect != ApplicablePermission {
			canProhibit[rule] = closed[rule] == RestrictionLayers && !open[""] && !open[rule]
		}
	}
	suppressed := i.precedence(precedence, effects, canProhibit)
	permission, restriction := false, false
	for rule, effect := range effects {
		if suppressed[rule] {
			continue
		}
		permission = permission || effect == ApplicablePermission
		restriction = restriction || effect != ApplicablePermission
	}
	if permission && restriction {
		i.reason(AuthorityConflict, "")
	}
	if restriction {
		for rule, effect := range effects {
			if suppressed[rule] || effect == ApplicablePermission {
				continue
			}
			if !canProhibit[rule] {
				i.reason(CoverageMissing, rule)
			} else if !permission {
				i.reason(effect, rule)
				i.result.Legal = Prohibited
			}
		}
	} else if permission && covered == PermissionLayers && !unresolved {
		i.reason(ApplicablePermission, "")
		i.result.Legal = Permitted
	}
	if covered != PermissionLayers || unresolved {
		i.reason(CoverageMissing, "")
	}
	if !permission && i.result.Legal != Prohibited {
		i.reason(PermissionMissing, "")
	}

	if i.citeInventory {
		i.cite(m.Permits.Evidence...)
	}
	for index, cited := range i.citedPermits {
		if cited {
			i.cite(m.Permits.Facts[index].Evidence...)
		}
	}
	return finishInterval(i.result)
}

func logicalRuleID(fragment SyntheticRule) RuleID {
	if fragment.origin != "" {
		return fragment.origin
	}
	return fragment.ID
}

func (p reviewedProof) activeRestrictions(active activeWindows) map[RuleID]bool {
	possible := make(map[RuleID]bool)
	for index, fragment := range p.snapshot.Rules {
		if active[ruleWindow][index] && fragment.Effect != Permission && fragment.Target == p.manifest.Target {
			possible[logicalRuleID(fragment)] = true
		}
	}
	for index, fact := range p.snapshot.Unresolved {
		if active[unresolvedWindow][index] && fact.Kind == PotentialRestriction && fact.Target == p.manifest.Target {
			possible[fact.origin] = true
		}
	}
	return possible
}

func (i *reviewedInterval) applyExemption(exemption ReviewedExemption, waived, uncertain map[RuleID]bool) {
	match, reason := i.applicability(exemption.Conditions)
	if match == NoMatch {
		return
	}
	i.cite(exemption.Evidence.Ref)
	if issue := i.p.sourceIssue(exemption.Evidence, false); issue != "" {
		uncertain[exemption.Restriction] = true
		i.reason(issue, exemption.Restriction)
	} else if match == Match {
		waived[exemption.Restriction] = true
	} else {
		uncertain[exemption.Restriction] = true
		i.reason(reason, exemption.Restriction)
	}
}

func (i *reviewedInterval) precedence(active []bool, effects map[RuleID]ReasonCode, canProhibit map[RuleID]bool) map[RuleID]bool {
	var edges []ReviewedPrecedence
	loses := make(map[RuleID]bool)
	for index, edge := range i.p.manifest.Precedence {
		if !active[index] || effects[edge.Winner] == "" || effects[edge.Loser] == "" {
			continue
		}
		match, reason := i.applicability(edge.Conditions)
		if match == NoMatch {
			continue
		}
		i.cite(edge.Evidence.Ref)
		if issue := i.p.sourceIssue(edge.Evidence, false); issue != "" {
			i.reason(issue, edge.Loser)
		} else if match == ApplicabilityUnknown {
			i.reason(reason, edge.Loser)
		} else if effects[edge.Winner] == ApplicablePermission || canProhibit[edge.Winner] {
			edges = append(edges, edge)
			loses[edge.Loser] = true
		}
	}
	// An already displaced rule cannot decide another conflict. Each
	// suppression requires a direct edge from an undefeated rule.
	suppressed := make(map[RuleID]bool)
	for _, edge := range edges {
		if !loses[edge.Winner] {
			suppressed[edge.Loser] = true
			i.reason(PrecedenceApplied, edge.Loser)
		}
	}
	return suppressed
}
