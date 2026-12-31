---
type: monthly
created: {{date}}
---

# {{title}}

## Progress this month

## Major accomplishments

## Important decisions

```base
filters:
  and:
    - 'type == "decision"'
    - 'file.ctime > now() - "31 days"'
properties:
  file.name:
    displayName: "Note"
  note.project:
    displayName: "Project"
views:
  - type: table
    name: Decisions
    order:
      - file.name
      - project
    sort:
      - property: file.name
        direction: DESC
```

## Money and business goals

## Learning

## Areas to improve

## Goals

```base
filters:
  and:
    - 'type == "goal"'
formulas:
  bar: '"█".repeat((number(progress) / 10).floor()) + "░".repeat(10 - (number(progress) / 10).floor()) + " " + number(progress).toString() + "%"'
properties:
  file.name:
    displayName: "Goal"
  note.status:
    displayName: "Status"
  note.area:
    displayName: "Area"
  note.deadline:
    displayName: "Deadline"
  formula.bar:
    displayName: "Progress"
views:
  - type: table
    name: Goals
    order:
      - file.name
      - area
      - status
      - deadline
      - formula.bar
```

Up: [[Reviews Index]]
