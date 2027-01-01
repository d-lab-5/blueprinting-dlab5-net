# Wrong examples for the operating model. ADR-0017.
#
# Each entry is a SPARQL Update that puts exactly one defect into
# garden-network.ttl. The lines starting with "#!" are the messages
# it must be refused with: all of them, and no other.

#! A graph must declare itself once as an operating model.
INSERT DATA { ex:x1 a om:OperatingModel ; om:languageVersion "om/0.1" }

#! A graph must name a language version this rule set knows.
DELETE DATA { ex:n000 om:languageVersion "om/0.1" } ;
INSERT DATA { ex:n000 om:languageVersion "om/9.0" }

#! Anything described with these terms must have exactly one known type.
INSERT DATA { ex:x1 om:accountable ex:n001 }

#! Everything a person reads about needs a name.
DELETE DATA { ex:n062 rdfs:label "Printed brochure" }

#! A tree has exactly one value stream without a parent.
DELETE DATA { ex:n013 om:parent ex:n010 }

#! A value stream has at most one parent, and it is a value stream.
INSERT DATA { ex:n013 om:parent ex:n011 }

#! A value stream is draft, active or retired.
DELETE DATA { ex:n013 om:status om:Draft } ;
INSERT DATA { ex:n013 om:status om:Proposing }

#! A value stream has one focus from the list.
DELETE DATA { ex:n013 om:focus om:Incubation }

#! A value stream depends on value streams, nothing else.
INSERT DATA { ex:n012 om:dependsOn ex:n020 }

#! The parents of a value stream must lead up to the root, never in a circle.
DELETE DATA { ex:n012 om:parent ex:n010 . ex:n013 om:parent ex:n010 } ;
INSERT DATA { ex:n012 om:parent ex:n013 . ex:n013 om:parent ex:n012 }

#! Accountable is one person, never a software agent.
DELETE DATA { ex:n012 om:accountable ex:n002 } ;
INSERT DATA { ex:n012 om:accountable ex:n004 }

#! An active value stream needs an accountable person.
DELETE DATA { ex:n011 om:accountable ex:n001 }

#! A working team with people in it needs an accountable person.
DELETE DATA { ex:n080 om:accountable ex:n001 }

#! A working team of software agents states no accountable person; the tree above it must give one.
INSERT DATA { ex:n083 om:accountable ex:n001 }

#! An objective belongs to one value stream.
DELETE DATA { ex:n023 om:objectiveOf ex:n013 }

#! An objective is draft, active or retired.
DELETE DATA { ex:n023 om:status om:Draft }

#! An active objective needs a key result with measure, baseline, target and date.
DELETE DATA { ex:n033 om:baseline 48.0 }

#! A key result belongs to one objective.
INSERT DATA { ex:n034 om:keyResultOf ex:n022 }

#! A key result says whether it measures an outcome or an output.
DELETE DATA { ex:n034 om:measureKind om:OutcomeMeasure }

#! A measure is one text.
INSERT DATA { ex:n034 om:measure "A second measure" }

#! A baseline is one decimal number.
INSERT DATA { ex:n034 om:baseline "about half" }

#! A target is one decimal number.
INSERT DATA { ex:n034 om:target "most of them" }

#! A target date is one day.
INSERT DATA { ex:n034 om:targetDate "next summer" }

#! A cycle has one first day, not after its last day.
DELETE DATA { ex:n040 om:firstDay "2027-01-01"^^xsd:date } ;
INSERT DATA { ex:n040 om:firstDay "2027-04-01"^^xsd:date }

#! A cycle has one last day.
DELETE DATA { ex:n040 om:lastDay "2027-03-31"^^xsd:date }

#! A measurement belongs to one key result.
DELETE DATA { ex:n041 om:measures ex:n030 }

#! A measurement has one decimal value.
DELETE DATA { ex:n041 om:value 31.0 }

#! An outcome loop belongs to one value stream.
DELETE DATA { ex:n050 om:loopOf ex:n011 }

#! A step belongs to one outcome loop.
DELETE DATA { ex:n051 om:stepOf ex:n050 }

#! An output belongs to one outcome loop.
DELETE DATA { ex:n062 om:outputOf ex:n050 }

#! An output serves key results, nothing else.
INSERT DATA { ex:n062 om:serves ex:n021 }

#! A wait is about one output.
DELETE DATA { ex:n073 om:waitOf ex:n062 }

#! A wait happens at one step.
DELETE DATA { ex:n073 om:atStep ex:n052 }

#! A wait is for one person or software agent.
DELETE DATA { ex:n073 om:waitsFor ex:n004 } ;
INSERT DATA { ex:n073 om:waitsFor ex:n080 }

#! A wait has one start, not after its end.
INSERT DATA { ex:n073 prov:endedAtTime "2027-02-01T08:00:00Z"^^xsd:dateTime }

#! A wait has at most one end.
INSERT DATA { ex:n070 prov:endedAtTime "2027-01-11T08:00:00Z"^^xsd:dateTime }

#! A team works on one value stream.
DELETE DATA { ex:n085 om:worksOn ex:n013 }

#! A team is draft, proposing or retired. No team may act alone yet.
DELETE DATA { ex:n083 om:status om:Proposing } ;
INSERT DATA { ex:n083 om:status om:ActingAlone }

#! A team pursues objectives, nothing else.
INSERT DATA { ex:n085 om:pursues ex:n034 }

#! A review date is one day.
INSERT DATA { ex:n085 om:reviewDue "soon" }

#! A working team needs members.
DELETE DATA { ex:n084 org:organization ex:n083 . ex:n084 a org:Membership . ex:n084 org:member ex:n004 . ex:n084 org:role ex:n007 }

#! A working team needs an objective to pursue.
DELETE DATA { ex:n083 om:pursues ex:n022 }

#! A working team needs a review date.
DELETE DATA { ex:n083 om:reviewDue "2027-06-30"^^xsd:date }

#! A working team needs an autonomy limit that a person approved.
DELETE DATA { ex:n095 om:verdict om:Approved } ;
INSERT DATA { ex:n095 om:verdict om:Rejected }

#! A team has at most one autonomy limit.
INSERT DATA { ex:x1 a om:AutonomyLimit ; om:limitOf ex:n083 ; om:allows om:Propose }

#! A member is one person or one software agent.
DELETE DATA { ex:n082 org:member ex:n003 }

#! A membership is in one team.
DELETE DATA { ex:n082 org:organization ex:n080 }

#! A member has a role.
DELETE DATA { ex:n082 org:role ex:n006 }

#! An autonomy limit applies to one team.
INSERT DATA { ex:x1 a om:AutonomyLimit ; om:allows om:Read }

#! An autonomy limit allows only actions from the list.
INSERT DATA { ex:n091 om:allows ex:x1 }

#! A decision is about one autonomy limit or ontology version.
INSERT DATA { ex:n108 om:decidesOn ex:n060 }

#! A decision approves or rejects.
DELETE DATA { ex:n108 om:verdict om:Approved }

#! A decision is made by one person, never by a software agent.
DELETE DATA { ex:n095 prov:wasAssociatedWith ex:n002 } ;
INSERT DATA { ex:n095 prov:wasAssociatedWith ex:n004 }

#! A decision has one time.
DELETE WHERE { ex:n095 prov:endedAtTime ?t }

#! A decision names its evidence.
DELETE DATA { ex:n095 prov:used ex:n093 }

#! A domain needs an accountable person.
DELETE DATA { ex:n100 om:accountable ex:n002 }

#! A domain contributes to a value stream.
DELETE DATA { ex:n100 om:contributesTo ex:n011 }

#! A domain uses at most one ontology version at a time.
INSERT DATA { ex:x1 a dcat:Dataset ; dcat:version "0.3.0" ; om:digest "0000000000000000000000000000000000000000000000000000000000000002" . ex:n100 om:usesVersion ex:x1 }

#! A domain links to where it lives.
DELETE DATA { ex:n100 dcat:landingPage <https://example.org/seed-catalogue> }

#! An ontology version has a version number.
DELETE DATA { ex:n101 dcat:version "0.2.0" }

#! An ontology version has the SHA-256 digest of its file.
DELETE DATA { ex:n101 om:digest "0000000000000000000000000000000000000000000000000000000000000001" } ;
INSERT DATA { ex:n101 om:digest "latest" }

#! A method record is about one ontology version.
DELETE DATA { ex:n106 om:recordOf ex:n101 }

#! A method record names one step of the method.
DELETE DATA { ex:n106 om:methodStep om:TestStep }

#! A method step passed or failed.
DELETE DATA { ex:n106 om:result om:Failed }

#! A method record says who did the step.
DELETE DATA { ex:n106 prov:wasAttributedTo ex:n004 }

#! A record has one time.
DELETE WHERE { ex:n106 prov:generatedAtTime ?t }

#! Anything described with these terms must have exactly one known type.
#! A membership is in one team.
#! An autonomy limit applies to one team.
DELETE DATA { ex:n083 a org:OrganizationalUnit } ;
INSERT DATA { ex:n083 a ex:SpecialTeam }

#! A member is one person or one software agent.
#! A method record says who did the step.
#! A wait is for one person or software agent.
INSERT DATA { ex:n004 a prov:Person }

#! A tree has exactly one value stream without a parent.
#! The parents of a value stream must lead up to the root, never in a circle.
INSERT DATA { ex:n010 om:parent ex:n013 }

#! A graph describes things; it does not define new kinds of things.
#! A member is one person or one software agent.
#! A method record says who did the step.
#! A wait is for one person or software agent.
INSERT DATA { prov:SoftwareAgent rdfs:subClassOf prov:Person }

#! Only terms that this version defines may be used.
INSERT DATA { ex:n012 <https://blueprinting.dlab5.net/ns/om#acountable> ex:n002 }
