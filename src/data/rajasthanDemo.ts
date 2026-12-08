import {
  ActivityLog,
  Expense,
  RouteLeg,
  SettlementRecord,
  Stop,
  Trip,
  TripMember,
} from '../types/tripsplit';

export interface DemoTripBundle {
  trip: Trip;
  members: TripMember[];
  stops: Stop[];
  routeLegs: RouteLeg[];
  expenses: Expense[];
  settlements: SettlementRecord[];
  activityLogs: ActivityLog[];
}

/**
 * Exact Rajasthan Trip scenario from Section 13 & PDF Section 9.
 * Stored purely in isolated demo state so real users' Firestore trips are never contaminated.
 */
export function createRajasthanDemoBundle(): DemoTripBundle {
  const tripId = 'demo_rajasthan_trip';

  const trip: Trip = {
    id: tripId,
    name: 'Rajasthan Heritage Loop',
    origin: 'New Delhi',
    destination: 'Udaipur',
    startDate: '2026-12-01',
    endDate: '2026-12-06',
    baseCurrency: 'INR',
    status: 'active',
    joinCode: 'RAJ2026X',
    createdBy: 'member_aman',
    version: 3,
  };

  const members: TripMember[] = [
    {
      id: 'member_aman',
      tripId,
      uid: 'demo_aman',
      displayName: 'Aman Verma',
      avatarColor: '#0F172A',
      role: 'admin',
      status: 'active',
      joinedAt: '2026-12-01T07:00:00',
      leftAt: '',
      inviteCode: 'RAJ2026X',
    },
    {
      id: 'member_riya',
      tripId,
      uid: 'demo_riya',
      displayName: 'Riya Kapoor',
      avatarColor: '#EA580C',
      role: 'member',
      status: 'active',
      joinedAt: '2026-12-01T07:15:00',
      leftAt: '',
      inviteCode: 'RAJ2026X',
    },
    {
      id: 'member_karan',
      tripId,
      uid: 'demo_karan',
      displayName: 'Karan Mehta',
      avatarColor: '#0284C7',
      role: 'member',
      status: 'active',
      joinedAt: '2026-12-01T07:20:00',
      leftAt: '',
      inviteCode: 'RAJ2026X',
    },
    {
      id: 'member_neha',
      tripId,
      uid: 'demo_neha',
      displayName: 'Neha Sharma',
      avatarColor: '#0D9488',
      role: 'member',
      status: 'active',
      joinedAt: '2026-12-04T09:00:00',
      leftAt: '',
      inviteCode: 'RAJ2026X',
    },
  ];

  const stops: Stop[] = [
    {
      id: 'stop_delhi',
      tripId,
      name: 'New Delhi',
      order: 0,
      arrivalTime: '2026-12-01T06:00',
      departureTime: '2026-12-01T06:40',
      stayDurationMinutes: 40,
      notes: 'Board Shatabdi Express from New Delhi Railway Station.',
      updatedBy: 'member_aman',
      version: 1,
    },
    {
      id: 'stop_jaipur',
      tripId,
      name: 'Jaipur',
      order: 1,
      arrivalTime: '2026-12-01T11:15',
      departureTime: '2026-12-03T08:30',
      stayDurationMinutes: 2715,
      notes: 'Amber Fort sunrise, Hawa Mahal walk, and dinner at Chokhi Dhani.',
      updatedBy: 'member_aman',
      version: 1,
    },
    {
      id: 'stop_ajmer',
      tripId,
      name: 'Ajmer',
      order: 2,
      arrivalTime: '2026-12-03T10:45',
      departureTime: '2026-12-03T15:00',
      stayDurationMinutes: 255,
      notes: 'Added mid-trip on Day 3 for Ana Sagar Lake & lunch stop.',
      updatedBy: 'member_riya',
      version: 1,
    },
    {
      id: 'stop_pushkar',
      tripId,
      name: 'Pushkar',
      order: 3,
      arrivalTime: '2026-12-03T15:45',
      departureTime: '2026-12-05T07:30',
      stayDurationMinutes: 2385,
      notes: 'Neha joins on Day 4 morning. Scooter rental around Pushkar Lake.',
      updatedBy: 'member_karan',
      version: 1,
    },
    {
      id: 'stop_udaipur',
      tripId,
      name: 'Udaipur',
      order: 4,
      arrivalTime: '2026-12-05T14:00',
      departureTime: '2026-12-06T19:00',
      stayDurationMinutes: 1740,
      notes: 'City Palace, Lake Pichola sunset boat ride, and final trip wrap-up.',
      updatedBy: 'member_aman',
      version: 1,
    },
  ];

  const routeLegs: RouteLeg[] = [
    {
      id: 'leg_delhi_jaipur',
      tripId,
      fromStopId: 'stop_delhi',
      toStopId: 'stop_jaipur',
      travelMode: 'train',
      estimatedMinutes: 275,
      notes: 'Ajmer Shatabdi Express (Coach C4)',
      version: 1,
    },
    {
      id: 'leg_jaipur_ajmer',
      tripId,
      fromStopId: 'stop_jaipur',
      toStopId: 'stop_ajmer',
      travelMode: 'car',
      estimatedMinutes: 135,
      notes: 'NH-48 private cab',
      version: 1,
    },
    {
      id: 'leg_ajmer_pushkar',
      tripId,
      fromStopId: 'stop_ajmer',
      toStopId: 'stop_pushkar',
      travelMode: 'car',
      estimatedMinutes: 45,
      notes: 'Ghat road cab climb to Pushkar',
      version: 1,
    },
    {
      id: 'leg_pushkar_udaipur',
      tripId,
      fromStopId: 'stop_pushkar',
      toStopId: 'stop_udaipur',
      travelMode: 'bus',
      estimatedMinutes: 390,
      notes: 'AC Volvo sleeper express',
      version: 1,
    },
  ];

  const expenses: Expense[] = [
    {
      id: 'exp_jaipur_hotel',
      tripId,
      title: 'Jaipur Heritage Hotel (Fixed Advance)',
      amountMinor: 900000, // ₹9,000.00
      currency: 'INR',
      category: 'Stay',
      expenseTimestamp: '2026-12-01T12:00:00',
      payerMemberId: 'member_aman',
      splitType: 'equal',
      participantMemberIds: ['member_aman', 'member_riya', 'member_karan'],
      sharesMinor: {
        member_aman: 300000,
        member_riya: 300000,
        member_karan: 300000,
      },
      isFixedAdvance: true,
      overriddenMemberIds: [],
      notes: 'Booked in advance for the original 3 travelers.',
      createdBy: 'member_aman',
      version: 1,
    },
    {
      id: 'exp_jaipur_dinner',
      tripId,
      title: 'Rajasthani Thali Dinner in Jaipur',
      amountMinor: 240000, // ₹2,400.00
      currency: 'INR',
      category: 'Food',
      expenseTimestamp: '2026-12-02T20:30:00',
      payerMemberId: 'member_riya',
      splitType: 'equal',
      participantMemberIds: ['member_aman', 'member_riya', 'member_karan'],
      sharesMinor: {
        member_aman: 80000,
        member_riya: 80000,
        member_karan: 80000,
      },
      isFixedAdvance: false,
      overriddenMemberIds: [],
      notes: 'Day 2 dinner before Neha joined on Day 4.',
      createdBy: 'member_riya',
      version: 1,
    },
    {
      id: 'exp_pushkar_scooters',
      tripId,
      title: 'Pushkar Scooter Rentals (Day 4)',
      amountMinor: 120000, // ₹1,200.00
      currency: 'INR',
      category: 'Transport',
      expenseTimestamp: '2026-12-04T11:30:00',
      payerMemberId: 'member_karan',
      splitType: 'equal',
      participantMemberIds: [
        'member_aman',
        'member_riya',
        'member_karan',
        'member_neha',
      ],
      sharesMinor: {
        member_aman: 30000,
        member_riya: 30000,
        member_karan: 30000,
        member_neha: 30000,
      },
      isFixedAdvance: false,
      overriddenMemberIds: [],
      notes: 'Split across all 4 members after Neha joined.',
      createdBy: 'member_karan',
      version: 1,
    },
  ];

  const activityLogs: ActivityLog[] = [
    {
      id: 'log_1',
      tripId,
      actorUid: 'demo_aman',
      actorName: 'Aman Verma',
      action: 'Trip Created',
      details: 'Created Rajasthan Heritage Loop (New Delhi -> Jaipur -> Pushkar -> Udaipur).',
      createdAt: '2026-12-01T07:00:00',
    },
    {
      id: 'log_2',
      tripId,
      actorUid: 'demo_aman',
      actorName: 'Aman Verma',
      action: 'Fixed Expense Added',
      details: 'Logged Jaipur Heritage Hotel (₹9,000) split across Aman, Riya, Karan.',
      createdAt: '2026-12-01T12:00:00',
    },
    {
      id: 'log_3',
      tripId,
      actorUid: 'demo_riya',
      actorName: 'Riya Kapoor',
      action: 'Expense Added',
      details: 'Logged Rajasthani Thali Dinner (₹2,400) paid by Riya on Day 2.',
      createdAt: '2026-12-02T20:30:00',
    },
    {
      id: 'log_4',
      tripId,
      actorUid: 'demo_riya',
      actorName: 'Riya Kapoor',
      action: 'Stop Inserted',
      details: 'Inserted Ajmer between Jaipur and Pushkar; preserved Delhi -> Jaipur train & Pushkar -> Udaipur bus.',
      createdAt: '2026-12-03T08:00:00',
    },
    {
      id: 'log_5',
      tripId,
      actorUid: 'demo_neha',
      actorName: 'Neha Sharma',
      action: 'Member Joined Mid-Trip',
      details: 'Neha joined on Day 4 (2026-12-04 09:00). Exempt from Day 1-2 expenses by default.',
      createdAt: '2026-12-04T09:00:00',
    },
    {
      id: 'log_6',
      tripId,
      actorUid: 'demo_karan',
      actorName: 'Karan Mehta',
      action: 'Expense Added',
      details: 'Logged Pushkar Scooter Rentals (₹1,200) split across all 4 active members.',
      createdAt: '2026-12-04T11:30:00',
    },
  ];

  return {
    trip,
    members,
    stops,
    routeLegs,
    expenses,
    settlements: [],
    activityLogs,
  };
}
