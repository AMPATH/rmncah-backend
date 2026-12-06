import dataSource from '../data-source.js';

import { AssessmentTemplate } from '../../emonc/site-assessments/templates/entities/assessment-template.entity.js';
import { AssessmentSection } from '../../emonc/site-assessments/templates/entities/assessment-section.entity.js';
import { AssessmentQuestion } from '../../emonc/site-assessments/templates/entities/assessment-question.entity.js';

/**
 * EmONC Mentorship Assessment Tool - questionnaire seed.
 * Idempotent per (code, version). To change the questionnaire, bump TEMPLATE_VERSION
 * (never edit a version that assessments already use).
 *
 * Scoring: every scored item is YES [1] / NO [0]; paired items (equipment, signal
 * functions) score one point per part. maxPoints below is the total available per question.
 */
const TEMPLATE_CODE = "EMONC_MENTORSHIP_ASSESSMENT";
const TEMPLATE_VERSION = '3';
const TEMPLATE_NAME = "EmONC Mentorship Assessment Tool";
const TEMPLATE_DESCRIPTION = "Monitors facility preparedness and actual performance of signal functions, morbidity and mortality arising from gaps, and EmONC competence of health care providers.";

const sections: Array<{
  code: string;
  title: string;
  description: string | null;
  order: number;
  isRequired: boolean;
  questions: Array<{
    code: string;
    text: string;
    helpText: string | null;
    responseType: string;
    options: Array<{ value: string; label: string }> | null;
    config: Record<string, unknown> | null;
    isRequired: boolean;
    maxPoints: number;
    crossReference: string | null;
    order: number;
  }>;
}> = [
  {
    "code": "PROFILE",
    "title": "Facility Profile",
    "description": "Facility name, MFL code, county and sub-county are taken from the selected facility record.",
    "order": 1,
    "isRequired": true,
    "questions": [
      {
        "code": "PROF.LEVEL",
        "text": "Facility level",
        "helpText": null,
        "responseType": "SELECT",
        "options": [
          {
            "value": "LEVEL_2",
            "label": "Level 2"
          },
          {
            "value": "LEVEL_3A",
            "label": "Level 3a"
          },
          {
            "value": "LEVEL_3B",
            "label": "Level 3b"
          },
          {
            "value": "LEVEL_4",
            "label": "Level 4"
          },
          {
            "value": "LEVEL_5",
            "label": "Level 5"
          },
          {
            "value": "LEVEL_6",
            "label": "Level 6"
          }
        ],
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "PROF.OWNERSHIP",
        "text": "Facility ownership",
        "helpText": null,
        "responseType": "SELECT",
        "options": [
          {
            "value": "GOK",
            "label": "GOK"
          },
          {
            "value": "FBO",
            "label": "FBO"
          },
          {
            "value": "PRIVATE",
            "label": "Private"
          }
        ],
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "PROF.GPS",
        "text": "GPS Code",
        "helpText": null,
        "responseType": "TEXT",
        "options": null,
        "config": null,
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "PROF.DATE",
        "text": "Date of assessment (DD/MM/YYYY)",
        "helpText": null,
        "responseType": "DATE",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "PROF.REVIEW_PERIOD",
        "text": "Review period",
        "helpText": null,
        "responseType": "TEXT",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 5
      },
      {
        "code": "PROF.START_TIME",
        "text": "Start time",
        "helpText": null,
        "responseType": "TIME",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 6
      },
      {
        "code": "PROF.END_TIME",
        "text": "End time",
        "helpText": null,
        "responseType": "TIME",
        "options": null,
        "config": null,
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 7
      },
      {
        "code": "PROF.PAC",
        "text": "Does this facility provide post abortion care services?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 8
      },
      {
        "code": "PROF.PAC_AREAS",
        "text": "If yes, in which service area is the service provided?",
        "helpText": null,
        "responseType": "MULTI_SELECT",
        "options": [
          {
            "value": "OPD_CASUALTY",
            "label": "OPD/Casualty"
          },
          {
            "value": "MCH_FP",
            "label": "MCH/FP"
          },
          {
            "value": "GYNAE_WARD",
            "label": "Gynae ward"
          },
          {
            "value": "OTHER",
            "label": "Other"
          }
        ],
        "config": {
          "requiredIf": {
            "questionCode": "PROF.PAC",
            "equals": true
          }
        },
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 9
      },
      {
        "code": "PROF.PAC_OTHER",
        "text": "Other service area (specify)",
        "helpText": null,
        "responseType": "TEXT",
        "options": null,
        "config": null,
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 10
      },
      {
        "code": "PROF.DELIVERIES",
        "text": "What is the total number of women who delivered at this facility across all three months preceding this assessment?",
        "helpText": "Use the maternity register to count all women who delivered at the facility.",
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 11
      },
      {
        "code": "PROF.DOC.NATIONAL_GUIDELINES",
        "text": "National Guidelines for Quality Obstetric and Perinatal Care (current edition) available",
        "helpText": "Availability of MNH policy and guideline documents. Confirm physically if the documents are available.",
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 12
      },
      {
        "code": "PROF.DOC.MENTORSHIP_MANUAL",
        "text": "EMONC mentorship manual (mentor/mentee) available",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 13
      },
      {
        "code": "PROF.DOC.OBSTETRIC_PROTOCOL",
        "text": "Basic obstetric protocol available",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 14
      },
      {
        "code": "PROF.DOC.PAC_GUIDELINES",
        "text": "Post-abortion Care Guidelines available",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 15
      },
      {
        "code": "PROF.DOC.PEDIATRICS_PROTOCOL",
        "text": "Pediatrics protocol available",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 16
      },
      {
        "code": "PROF.DOC.NEONATAL_PROTOCOL",
        "text": "Neonatal protocol available",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 17
      }
    ]
  },
  {
    "code": "HR",
    "title": "1. Human Resources",
    "description": "Ask the question about the last 24 hours. All shifts should be covered to score ",
    "order": 2,
    "isRequired": true,
    "questions": [
      {
        "code": "HR.1",
        "text": "What is the total number of staff in the maternity and newborn units?",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "maternityNurses",
              "label": "Nurses",
              "groupLabel": "Maternity unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "maternityClinicalOfficers",
              "label": "Clinical officers",
              "groupLabel": "Maternity unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "maternityMedicalOfficers",
              "label": "Medical officers",
              "groupLabel": "Maternity unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "maternityObstetricians",
              "label": "Obstetricians",
              "groupLabel": "Maternity unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "maternityPaediatricians",
              "label": "Paediatricians",
              "groupLabel": "Maternity unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "newbornNurses",
              "label": "Nurses",
              "groupLabel": "New-born unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "newbornClinicalOfficers",
              "label": "Clinical officers",
              "groupLabel": "New-born unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "newbornMedicalOfficers",
              "label": "Medical officers",
              "groupLabel": "New-born unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "newbornObstetricians",
              "label": "Obstetricians",
              "groupLabel": "New-born unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "newbornPaediatricians",
              "label": "Paediatricians",
              "groupLabel": "New-born unit",
              "type": "NUMBER",
              "min": 0
            },
            {
              "key": "theatreNurses",
              "label": "Nurses",
              "groupLabel": "Maternity theatre (as applicable)",
              "type": "NUMBER",
              "min": 0,
              "isRequired": false
            },
            {
              "key": "theatreClinicalOfficers",
              "label": "Clinical officers",
              "groupLabel": "Maternity theatre (as applicable)",
              "type": "NUMBER",
              "min": 0,
              "isRequired": false
            },
            {
              "key": "theatreMedicalOfficers",
              "label": "Medical officers",
              "groupLabel": "Maternity theatre (as applicable)",
              "type": "NUMBER",
              "min": 0,
              "isRequired": false
            },
            {
              "key": "theatreObstetricians",
              "label": "Obstetricians",
              "groupLabel": "Maternity theatre (as applicable)",
              "type": "NUMBER",
              "min": 0,
              "isRequired": false
            },
            {
              "key": "theatrePaediatricians",
              "label": "Paediatricians",
              "groupLabel": "Maternity theatre (as applicable)",
              "type": "NUMBER",
              "min": 0,
              "isRequired": false
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "HR.2",
        "text": "Have at least 2 skilled and trained birth attendants, who can currently perform routine delivery, been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "HR.3",
        "text": "Has at least 1 provider trained and can currently administer parenteral antibiotics, been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.1; 6.11",
        "order": 3
      },
      {
        "code": "HR.4",
        "text": "Has at least 1 provider trained and can currently administer uterotonics been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.2",
        "order": 4
      },
      {
        "code": "HR.5",
        "text": "Has at least 1 provider trained and can currently administer anticonvulsants been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.3",
        "order": 5
      },
      {
        "code": "HR.6",
        "text": "Has at least 1 provider trained and can currently perform manual removal of placenta been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.4",
        "order": 6
      },
      {
        "code": "HR.7",
        "text": "Has at least 1 provider trained and can currently perform manual vacuum aspiration (MVA) been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.5",
        "order": 7
      },
      {
        "code": "HR.8",
        "text": "Has at least 1 provider trained and can currently perform assisted vaginal delivery been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.6",
        "order": 8
      },
      {
        "code": "HR.9",
        "text": "Has at least 1 provider trained and can currently perform new-born resuscitation with a bag and mask been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.7",
        "order": 9
      },
      {
        "code": "HR.10",
        "text": "Has an operating theatre team (Doctor, anesthetist, 2 theatre nurses) to perform caesarean section been available at all times?",
        "helpText": "All must be there to score.",
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.8",
        "order": 10
      },
      {
        "code": "HR.11",
        "text": "Has at least 1 provider trained and can currently process blood for transfusion available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.9",
        "order": 11
      },
      {
        "code": "HR.12",
        "text": "Has at least 1 provider trained and can currently administer blood transfusion been available at all times?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.9",
        "order": 12
      },
      {
        "code": "HR.13",
        "text": "Has at least 1 provider working in maternity unit trained on EmONC?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 13
      },
      {
        "code": "HR.14",
        "text": "Has at least 1 provider with the knowledge of the use of NASG?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 14
      }
    ]
  },
  {
    "code": "EQ",
    "title": "2. Equipment and Supplies",
    "description": "Are the following currently in working order and available in quantity enough to satisfy the current caseload for one month in maternity? The questions do not refer to other departments.",
    "order": 3,
    "isRequired": true,
    "questions": [
      {
        "code": "EQ.1",
        "text": "Assorted IV cannulas/branulas",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.1; 6.11",
        "order": 1
      },
      {
        "code": "EQ.2",
        "text": "Assorted disposable syringes with needles",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "EQ.3",
        "text": "Elbow gloves/gynecological gloves",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.4",
        "order": 3
      },
      {
        "code": "EQ.4",
        "text": "PPH Management kit (Large bore cannulas, Misoprostol, balloon tamponade, IV fluid, giving sets, 2-way Foleys catheters, and specimen bottles)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "EQ.5",
        "text": "Sterile surgical gloves",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 5
      },
      {
        "code": "EQ.6",
        "text": "Assorted suture material",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 6
      },
      {
        "code": "EQ.7",
        "text": "Blood pressure measurement equipment (Digital BP machine or sphygmomanometer + stethoscope)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 7
      },
      {
        "code": "EQ.8",
        "text": "MVA kit (2 pairs of sterile gloves, 1 tray, 1 kidney dish, 1 gallipot, sponge holding forceps, ovum forceps, tenaculum, karmas cannula and adapter, syringe and piston, Cuscoâ€™s speculum, 2 small gallipots)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.5",
        "order": 8
      },
      {
        "code": "EQ.9",
        "text": "Delivery Kit (5 Green towels, 1 Tray 10*14, 2 straight artery forceps 8â€™, cord scissors, episiotomy scissors, 2 needle holder 7 inches, 2 large kidney dish 10 inches, cord clamps, and 1 Gallipot)",
        "helpText": "Randomly check 1 kit for contents.",
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.6",
        "order": 9
      },
      {
        "code": "EQ.10",
        "text": "Ambu bag (200-300 ML capacity) with masks (neonatal â€“ pre-term (size 0))",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.7",
        "order": 10
      },
      {
        "code": "EQ.11",
        "text": "Ambu bag (200-300 ML capacity) with masks (neonatal â€“ term (size 1))",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.7",
        "order": 11
      },
      {
        "code": "EQ.12",
        "text": "Ambu bag (1.5 L capacity) with masks (adult)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 12
      },
      {
        "code": "EQ.13",
        "text": "Fetoscope/handheld fetal heart monitor / digital fetoscope",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 13
      },
      {
        "code": "EQ.14",
        "text": "Portable Examination lamp",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 14
      },
      {
        "code": "EQ.15",
        "text": "Assorted Sims speculums (small, medium, large)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 15
      },
      {
        "code": "EQ.16",
        "text": "Functional suction machines and catheters or penguin suction",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.7",
        "order": 16
      },
      {
        "code": "EQ.17",
        "text": "Functional Infant Resuscitation Unit/ Radiant Warmer/Resuscitaire",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.7",
        "order": 17
      },
      {
        "code": "EQ.18",
        "text": "Oxygen set (portable cylinder or central wall supply with mask or nasal cannula with mask tubing and flow meter) or Concentrator",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 18
      },
      {
        "code": "EQ.19",
        "text": "Patella Hammer",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 19
      },
      {
        "code": "EQ.20",
        "text": "Thermometer",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 20
      },
      {
        "code": "EQ.21",
        "text": "Cut down tray",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 21
      },
      {
        "code": "EQ.22",
        "text": "Vacuum Extractor set",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.6",
        "order": 22
      },
      {
        "code": "EQ.23",
        "text": "Non Pneumatic Anti-shock garment (NASG)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 23
      },
      {
        "code": "EQ.24",
        "text": "Oropharyngeal airway for adults",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 24
      },
      {
        "code": "EQ.25",
        "text": "Urine strips (both Proteinuria and sugar dip sticks) in the labor ward and laboratory",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 25
      },
      {
        "code": "EQ.26",
        "text": "Is there a functioning refrigerator available for cold-chain drugs and lab reagents in the facility that is powered 24/7? (excludes KEPI fridges)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 26
      },
      {
        "code": "EQ.27",
        "text": "Complete C-section set (1 Mayo Scissors 14.5cm TC Straight; 1 Mayo Scissors 14.5cm TC Curved; 1 Mayo Hager Needle Holder 16cm TC; 1 Heaney Needle Holder 21cm TC; 1 Scalpel Handle 4; 4 Blades for Scalpel Handle 4; 2 Stile Forceps 20cm; 2 Dissection Forceps 16cm; 1 Tissue Forceps 1:2 16cm; 1 Lane Forceps 1:2 18cm; 6 Kelly Forceps 14cm Straight; 6 Kelly Forceps 14cm Curved; 2 Crile Forceps 1:2 14cm; 1 Allis Tissue Forceps 4:5 19cm; 4 Backhaus Towel Forceps 11cm; 1 Doyen Retractor 50x85mm 25cm; 1 Kelly Retractor 65x50mm 26cm; 2 Foerster Sponge Forceps 25cm; 1 Sterilizer container with lid)",
        "helpText": "Randomly check 1 kit for contents.",
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.8",
        "order": 27
      },
      {
        "code": "EQ.28",
        "text": "Is there any blood/blood products currently stored in the facility with blood giving sets/transfusion sets?",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.9",
        "order": 28
      },
      {
        "code": "EQ.28A",
        "text": "Glucometer",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isRequired": false
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isRequired": false,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 29
      },
      {
        "code": "EQ.29",
        "text": "Hemoglobin meter with reagents",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.9",
        "order": 30
      },
      {
        "code": "EQ.30",
        "text": "Blood grouping and cross-matching kit to include each of water bath, centrifuge, and reagents, cold chain blood carriers",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": "6.9",
        "order": 31
      },
      {
        "code": "EQ.31",
        "text": "Is there a functioning refrigerator available in the facility that is powered 24/7 for storing blood?",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "available",
              "label": "Available and functional",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "sufficient",
              "label": "Enough for current caseload for at least one month",
              "type": "YES_NO",
              "isScored": true,
              "points": 1,
              "yesRequires": "available"
            }
          ]
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 32
      }
    ]
  },
  {
    "code": "DR",
    "title": "3. Drugs",
    "description": "Are the following drugs in stock and not expired?",
    "order": 4,
    "isRequired": true,
    "questions": [
      {
        "code": "DR.1",
        "text": "IM/IV gentamycin",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.1; 6.11",
        "order": 1
      },
      {
        "code": "DR.2",
        "text": "Benzyl penicillin (e.g. Crystapen IV)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.1; 6.11",
        "order": 2
      },
      {
        "code": "DR.3",
        "text": "Metronidazole (IV)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.1; 6.11",
        "order": 3
      },
      {
        "code": "DR.4",
        "text": "Cephalosporin (IM/IV)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "DR.5",
        "text": "Parenteral oxytocin",
        "helpText": "Only score YES if cold chain is maintained.",
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.2",
        "order": 5
      },
      {
        "code": "DR.6",
        "text": "Carbetocin",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 6
      },
      {
        "code": "DR.7",
        "text": "Oral Misoprostol",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 7
      },
      {
        "code": "DR.8",
        "text": "Tranexamic acid",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 8
      },
      {
        "code": "DR.9",
        "text": "Magnesium sulphate",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.3",
        "order": 9
      },
      {
        "code": "DR.10",
        "text": "Calcium gluconate",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.3",
        "order": 10
      },
      {
        "code": "DR.11",
        "text": "Diazepam (IV/IM)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 11
      },
      {
        "code": "DR.12",
        "text": "Local Anesthetic agent for IM (e.g., lignocaine)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 12
      },
      {
        "code": "DR.13",
        "text": "Anti-hypertensive oral drugs (Methyldopa/labetalol/nifedipine/hydralazine)",
        "helpText": "Score YES if any is available.",
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 13
      },
      {
        "code": "DR.13A",
        "text": "Parenteral anti-hypertensive (labetalol/hydralazine)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 14
      },
      {
        "code": "DR.14",
        "text": "Corticosteroids e.g., Dexamethasone",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.10",
        "order": 15
      },
      {
        "code": "DR.15",
        "text": "Spinal anesthesia with assorted spinal needles",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.8",
        "order": 16
      },
      {
        "code": "DR.16",
        "text": "General anesthesia",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.8",
        "order": 17
      },
      {
        "code": "DR.17",
        "text": "IV Fluids assorted (Normal saline or Ringerâ€™s lactate or Half strength Darrowâ€™s-HSD) with IV administration set",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.12",
        "order": 18
      },
      {
        "code": "DR.18",
        "text": "IV Fluids assorted (10%, 5% dextrose) with IV administration set",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.12",
        "order": 19
      }
    ]
  },
  {
    "code": "REF",
    "title": "4. Referral",
    "description": null,
    "order": 5,
    "isRequired": true,
    "questions": [
      {
        "code": "REF.1",
        "text": "In the most recent referral, did you notify or were you notified of a referral before the patient arrived in the receiving facility?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "REF.2",
        "text": "Does the maternity unit have access to a functional phone?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "REF.3",
        "text": "Do you have access to ambulance services available 24/7 for maternity referrals to higher level facilities?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "REF.4",
        "text": "Was the most recent referral accompanied by a skilled health personnel?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 4
      }
    ]
  },
  {
    "code": "ESS",
    "title": "5. Other Essential Services",
    "description": null,
    "order": 6,
    "isRequired": true,
    "questions": [
      {
        "code": "ESS.1",
        "text": "Is there running water in the maternity unit?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "ESS.2",
        "text": "Has electricity been available 24/7 including a combination of back-up power (Solar, generator, rechargeable batteries etc) sources available?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": "6.8",
        "order": 2
      },
      {
        "code": "ESS.3",
        "text": "Does the facility have disability friendly services, for example, sanitary facilities, adjustable beds, sign language, ramp?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "ESS.4",
        "text": "Please select 5 labour care guides at random. Have the LCGs been appropriately used to monitor labour for ALL of the following: foetal heart rate, maternal condition and reporting of the outcome of labour?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 4
      }
    ]
  },
  {
    "code": "SF",
    "title": "6. Signal Function Capacity",
    "description": "For each signal function, based on the availability of equipment, supplies, drugs, and sufficiently skilled and experienced staff, and cases performed, indicate if the facility has the capacity (last 24 hours) and performed the signal function (last three months).",
    "order": 7,
    "isRequired": true,
    "questions": [
      {
        "code": "SF.1",
        "text": "Administer parenteral antibiotics to the mother",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "SF.2",
        "text": "Administer uterotonics drugs",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "SF.3",
        "text": "Administer anticonvulsants for pre-eclampsia and eclampsia",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "SF.4",
        "text": "Perform manual removal of placenta",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "SF.5",
        "text": "Remove retained products â€“ MVA",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 5
      },
      {
        "code": "SF.6",
        "text": "Perform assisted vaginal delivery (e.g. vacuum)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 6
      },
      {
        "code": "SF.7",
        "text": "Perform new-born resuscitation with a bag and mask",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 7
      },
      {
        "code": "SF.8",
        "text": "Perform surgery, for example a caesarean section",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "LACK_OF_ELECTRICITY",
                  "label": "Lack of electricity"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "LACK_OF_ELECTRICITY",
                  "label": "Lack of electricity"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 8
      },
      {
        "code": "SF.9",
        "text": "Perform blood transfusion",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "LACK_OF_BLOOD",
                  "label": "Lack of blood"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "LACK_OF_BLOOD",
                  "label": "Lack of blood"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "BASIC"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 9
      },
      {
        "code": "SF.10",
        "text": "Administer corticosteroids in preterm labour (Dexamethasone)",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "ADDITIONAL"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 10
      },
      {
        "code": "SF.11",
        "text": "Administer parenteral antibiotics to the new-born",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "ADDITIONAL"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 11
      },
      {
        "code": "SF.12",
        "text": "Administer IV fluids to a new-born",
        "helpText": null,
        "responseType": "COMPOSITE",
        "options": null,
        "config": {
          "parts": [
            {
              "key": "capacity",
              "label": "In the last 24 hours: has the capacity to perform the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "capacityReasons",
              "label": "Reason if did not have the capacity",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            },
            {
              "key": "performed",
              "label": "In the last three months: performed the signal function",
              "type": "YES_NO",
              "isScored": true,
              "points": 1
            },
            {
              "key": "performedReasons",
              "label": "Reason if did not perform the signal function",
              "type": "MULTI_SELECT",
              "isRequired": false,
              "options": [
                {
                  "value": "LACK_OF_DRUG",
                  "label": "Lack of drug"
                },
                {
                  "value": "LACK_OF_EQUIPMENT_SUPPLIES",
                  "label": "Lack of equipment & supplies"
                },
                {
                  "value": "LACK_OF_SKILLS",
                  "label": "Lack of skills"
                },
                {
                  "value": "LACK_OF_CONFIDENCE",
                  "label": "Lack of confidence"
                },
                {
                  "value": "NO_INDICATION",
                  "label": "No indication"
                },
                {
                  "value": "OTHER",
                  "label": "Other reasons"
                }
              ]
            }
          ],
          "group": "ADDITIONAL"
        },
        "isRequired": true,
        "maxPoints": 2,
        "crossReference": null,
        "order": 12
      }
    ]
  },
  {
    "code": "MENT",
    "title": "7. Mentorship Process",
    "description": null,
    "order": 8,
    "isRequired": true,
    "questions": [
      {
        "code": "MENT.1",
        "text": "Does the facility have a functional skills lab?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "MENT.2",
        "text": "Does the facility have the bare minimal equipment required for the skills lab (i.e. manikins, delivery bed, consumable supplies)?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "MENT.3",
        "text": "Does the facility have EmONC mentors?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "MENT.4",
        "text": "Does the facility have health care providers currently undergoing EmONC mentorship (mentee)?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "MENT.5",
        "text": "Does the facility have records of health care providers who have undergone EmONC mentorship?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 5
      }
    ]
  },
  {
    "code": "DATA",
    "title": "8. Data",
    "description": "Data for the various indicators for the period under review (number of).",
    "order": 9,
    "isRequired": true,
    "questions": [
      {
        "code": "DATA.1",
        "text": "Maternal deaths",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "DATA.2",
        "text": "Maternal deaths audited (evidence by audit reports)",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "DATA.3",
        "text": "Perinatal deaths",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "DATA.4",
        "text": "Perinatal deaths audited (evidence by audit reports)",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "DATA.5",
        "text": "Ante partum Hemorrhage (APH)",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 5
      },
      {
        "code": "DATA.6",
        "text": "Post-Partum Hemorrhage (PPH)",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 6
      },
      {
        "code": "DATA.7",
        "text": "Hypertensive disorders (Pre-Eclampsia/Eclampsia)",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 7
      },
      {
        "code": "DATA.8",
        "text": "Ruptured Uterus",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 8
      },
      {
        "code": "DATA.9",
        "text": "Obstructed Labour",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 9
      },
      {
        "code": "DATA.10",
        "text": "Pregnancy related Infections (Sepsis)",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 10
      }
    ]
  },
  {
    "code": "IPC",
    "title": "9. Infection Prevention Control (IPC)",
    "description": null,
    "order": 10,
    "isRequired": true,
    "questions": [
      {
        "code": "IPC.1",
        "text": "Is there clean running water/sanitizers?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "IPC.2",
        "text": "Is the waste segregated? (color-coded bins and liners)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "IPC.3",
        "text": "Are the antiseptics available?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "IPC.4",
        "text": "Are the disinfectants available?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "IPC.5",
        "text": "Is there a facility for sterilization?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 5
      }
    ]
  },
  {
    "code": "EXIT",
  title: '10. Exit Questionnaire',
    "description": null,
    "order": 11,
    "isRequired": true,
    "questions": [
      {
        "code": "EXIT.GATE",
        "text": "Does the health care provider give clients an exit questionnaire?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "EXIT.1",
        "text": "Did you receive an informed consent?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "EXIT.2",
        "text": "",
        "helpText": null,
        "responseType": "UNRESOLVED",
        "options": null,
        "config": null,
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "EXIT.3",
        "text": "",
        "helpText": null,
        "responseType": "UNRESOLVED",
        "options": null,
        "config": null,
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "EXIT.4",
        "text": "",
        "helpText": null,
        "responseType": "UNRESOLVED",
        "options": null,
        "config": null,
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 5
      },
      {
        "code": "EXIT.5",
        "text": "",
        "helpText": null,
        "responseType": "UNRESOLVED",
        "options": null,
        "config": null,
        "isRequired": false,
        "maxPoints": 0,
        "crossReference": null,
        "order": 6
      }
    ]
  },
  {
    "code": "MPDSR",
    "title": "MPDSR (Maternal and Perinatal Death Surveillance and Response)",
    "description": null,
    "order": 12,
    "isRequired": true,
    "questions": [
      {
        "code": "MPDSR.1",
        "text": "Does this facility have an MPDSR committee?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "MPDSR.2",
        "text": "Are ALL maternal death review notes uploaded to DHIS 2?",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "MPDSR.3",
        "text": "Number of maternal death records sampled from preceding 12 months",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "MPDSR.4",
        "text": "Number of sampled maternal deaths from preceding 12 months audited",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "MPDSR.5",
        "text": "Total perinatal deaths reported in facility statistics in preceding 3 months",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 5
      },
      {
        "code": "MPDSR.6",
        "text": "Perinatal deaths recorded (count from maternity/NBU registers) in preceding 3 months",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 6
      },
      {
        "code": "MPDSR.7",
        "text": "Number of perinatal deaths audited in the preceding 3 months",
        "helpText": null,
        "responseType": "NUMBER",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 0,
        "crossReference": null,
        "order": 7
      }
    ]
  },
  {
    "code": "QI",
    "title": "Quality Improvement",
    "description": "Total score out of 5.",
    "order": 13,
    "isRequired": true,
    "questions": [
      {
        "code": "QI.1",
        "text": "Team formed with list of members available",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 1
      },
      {
        "code": "QI.2",
        "text": "WIT meetings held at least monthly with minutes available, each meeting with actionable item",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 2
      },
      {
        "code": "QI.3",
        "text": "Team has at least three indicators it is working to improve (evidence in minutes, WIT meeting guide, data abstraction tools, and run charts)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 3
      },
      {
        "code": "QI.4",
        "text": "Team regularly reviews data in its meetings (evidence from minutes, run charts, etc.)",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 4
      },
      {
        "code": "QI.5",
        "text": "Team has evidence of successful completion of an improvement project",
        "helpText": null,
        "responseType": "YES_NO",
        "options": null,
        "config": null,
        "isRequired": true,
        "maxPoints": 1,
        "crossReference": null,
        "order": 5
      },
      {
  code: 'QI.6',
  text: 'Total score / 5â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦â€¦.',
  helpText: null,
  responseType: 'UNRESOLVED',
  options: null,
  config: null,
  isRequired: false,
  maxPoints: 0,
  crossReference: null,
  order: 6,
},

    ]
  }
];

function mapQuestionType(responseType: string): AssessmentQuestion["type"] {
  switch (responseType) {
    case 'YES_NO':
      return 'YES_NO' as AssessmentQuestion['type'];
    case 'NUMBER':
      return 'NUMBER' as AssessmentQuestion['type'];
    case 'COMPOSITE':
      return 'NUMBER_GROUP' as AssessmentQuestion['type'];
    case 'DATE':
      return 'DATE' as AssessmentQuestion['type'];
    case 'SELECT':
      return 'SELECT' as AssessmentQuestion['type'];
    case 'MULTI_SELECT':
      return 'MULTI_SELECT' as AssessmentQuestion['type'];
    case 'TIME':
    case 'TEXT':
      return 'TEXT' as AssessmentQuestion['type'];
    default:
      return 'UNRESOLVED' as AssessmentQuestion['type'];
  }
}

async function seed() {
  await dataSource.initialize();

  try {
    await dataSource.transaction(async (manager) => {
      const existing = await manager.findOne(AssessmentTemplate, {
        where: { code: TEMPLATE_CODE, version: TEMPLATE_VERSION },
      });

      if (existing) {
        console.log(
          `Template ${TEMPLATE_CODE} v${TEMPLATE_VERSION} already exists. No changes made.`,
        );
        return;
      }

      await manager.update(
        AssessmentTemplate,
        { code: TEMPLATE_CODE, isActive: true },
        { isActive: false },
      );

      const template = await manager.save(
        manager.create(AssessmentTemplate, {
          code: TEMPLATE_CODE,
          version: TEMPLATE_VERSION,
          name: TEMPLATE_NAME,
          description: TEMPLATE_DESCRIPTION,
          isActive: true,
        }),
      );

      let questionCount = 0;

      for (const sectionData of sections) {
        const section = await manager.save(
          manager.create(AssessmentSection, {
            templateId: template.id,
            code: sectionData.code,
            title: sectionData.title,
            description: sectionData.description,
            order: sectionData.order,
            isRequired: sectionData.isRequired,
            isActive: true,
          }),
        );

        const questions = sectionData.questions.map((questionData) =>
          manager.create(AssessmentQuestion, {
            sectionId: section.id,
            code: questionData.code,
            question: questionData.text,
            type: mapQuestionType(questionData.responseType),
            order: questionData.order,
            isRequired: questionData.isRequired,
            isAnswerable: questionData.responseType !== 'UNRESOLVED',
            configuration: {
              helpText: questionData.helpText,
              responseType: questionData.responseType,
              options: questionData.options,
              config: questionData.config,
              maxPoints: questionData.maxPoints,
              crossReference: questionData.crossReference,
            },
          }),
        );

        await manager.save(questions, { chunk: 100 });
        questionCount += questions.length;
      }

      console.log(
        `Seeded ${TEMPLATE_CODE} v${TEMPLATE_VERSION}: ${sections.length} sections, ${questionCount} questions.`,
      );
    });
  } finally {
    await dataSource.destroy();
  }
}

seed().catch((error: unknown) => {
  console.error('Failed to seed EmONC assessment template:', error);
  process.exitCode = 1;
});