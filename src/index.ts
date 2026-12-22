import express from 'express';
import {ReminderUseCases} from '@modules/reminders/application/ReminderUseCases';
import {ReminderRepositoryPrisma} from '@modules/reminders/infrastructure/ReminderRepositoryPrisma';
import {ReminderController} from '@modules/reminders/interface/ReminderController';
import {ReminderRoutes} from '@modules/reminders/interface/ReminderRoutes';
import {CarReminderContextProvider} from '@modules/car/infrastructure/CarReminderContextProvider';
import path from 'path';
import {PrismaClient} from '@prisma/client';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config(); // Load .env
dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), override: true }); // Load .env.local if exists

import swaggerUi from 'swagger-ui-express';
import {swaggerSpec} from './docs/openapi';

import {CommentaryRepositoryPrisma} from '@modules/commentary/infrastructure/CommentaryRepositoryPrisma';

import {CommentaryPresenter} from './modules/commentary/domain/CommentaryPresenter';
import {GetCommentaryForFeatureUseCase} from './modules/commentary/application/GetCommentaryUseCase';
import {CreateCommentaryUseCase} from './modules/commentary/application/CreateCommentaryUseCase';
import {CommentaryController} from './modules/commentary/interface/CommentaryController';
import {CommentatorRepositoryPrisma} from '@modules/commentary/infrastructure/CommentatorRepositoryPrisma';
import {ListCommentatorsUseCase} from '@modules/commentary/application/ListCommentatorsUseCase';
import {FeatureController} from '@modules/features/interface/FeatureController';
import {ListFeaturesUseCase} from '@modules/features/application/ListFeaturesUseCase';
import {FeaturesRepositoryPrisma} from '@modules/features/infrastructure/FeaturesRepositoryPrisma';
import {featureRoutes} from '@modules/features/interface/FeatureRoutes';
import {CommentaryRoutes} from '@modules/commentary/interface/CommentaryRoutes';
import {CarRoutes} from '@modules/car/interface/CarRoutes';
import {CarController} from '@modules/car/interface/CarController';
import {FuelController} from '@modules/car/interface/FuelController';
import {ServiceController} from '@modules/car/interface/ServiceController';
import {CarRepositoryPrisma} from '@modules/car/infrastructure/CarRepositoryPrisma';
import {ServiceRecordRepositoryPrisma} from '@modules/car/infrastructure/ServiceRecordRepositoryPrisma';
import {CreateServiceRecordUseCase} from '@modules/car/application/CreateServiceRecordUseCase';
import {ListServiceRecordsUseCase} from '@modules/car/application/ListServiceRecordsUseCase';
import {GetFuelStatisticsUseCase} from '@modules/car/application/GetFuelStatisticsUseCase';
import {GetCarAnalyticsUseCase, CarAnalyticsResponse} from '@modules/car/application/GetCarAnalyticsUseCase';
import {GenerateFuelChartsUseCase} from '@modules/car/application/GenerateFuelChartsUseCase';
import {CarAnalyticsRepositoryPrisma} from '@modules/car/infrastructure/CarAnalyticsRepositoryPrisma';
import {MemoryCarAnalyticsCache} from '@modules/car/infrastructure/MemoryCarAnalyticsCache';
import {CarAnalyticsController} from '@modules/car/interface/CarAnalyticsController';
import {LocalChartGenerator} from '@modules/charts/application/LocalChartGenerator';
import {HealthRepositoryPrisma} from '@modules/health/infrastructure/HealthRepositoryPrisma';
import {HealthUseCases} from '@modules/health/application/HealthUseCases';
import {HealthController} from '@modules/health/interface/HealthController';
import {HealthRoutes} from '@modules/health/interface/HealthRoutes';
import {GetFamilyTreeFileUseCase} from '@modules/family-tree/application/GetFamilyTreeFileUseCase';
import {NextcloudFamilyTreeProvider} from '@modules/family-tree/infrastructure/NextcloudFamilyTreeProvider';
import {FamilyTreeController} from '@modules/family-tree/interface/FamilyTreeController';
import {FamilyTreeRoutes} from '@modules/family-tree/interface/FamilyTreeRoutes';
import {SendChatMessageUseCase} from '@modules/ai-chat/application/SendChatMessageUseCase';
import {OllamaChatProvider} from '@modules/ai-chat/infrastructure/OllamaChatProvider';
import {StaticPersonaCatalog} from '@modules/ai-chat/infrastructure/StaticPersonaCatalog';
import {AiChatController} from '@modules/ai-chat/interface/AiChatController';
import {AiChatRoutes} from '@modules/ai-chat/interface/AiChatRoutes';
import {ChatConversationUseCases} from '@modules/ai-chat/application/ChatConversationUseCases';
import {ChatConversationRepositoryPrisma} from '@modules/ai-chat/infrastructure/ChatConversationRepositoryPrisma';
import {ChatConversationController} from '@modules/ai-chat/interface/ChatConversationController';
import {ChatConversationRoutes} from '@modules/ai-chat/interface/ChatConversationRoutes';
import {TranscribeAudioUseCase} from '@modules/ai-chat/application/TranscribeAudioUseCase';
import {HttpSpeechTranscriber} from '@modules/ai-chat/infrastructure/HttpSpeechTranscriber';
import {SpeechRoutes} from '@modules/ai-chat/interface/SpeechRoutes';

// Shared Connectors
import {SmartThingsHttpClient} from './shared/connectors/smartthings/infrastructure/SmartThingsHttpClient';
import {
    SmartThingsConfigRepositoryPrisma
} from './shared/connectors/smartthings/infrastructure/SmartThingsConfigRepositoryPrisma';

// AGD Module
import {GetAgdDevicesUseCase} from '@modules/smart-agd/application/GetAgdDevicesUseCase';
import {AgdController} from '@modules/smart-agd/interface/AgdController';
import {AgdRoutes} from '@modules/smart-agd/interface/AgdRoutes';
import {SmartThingsAgdAdapter} from '@modules/smart-agd/infrastructure/SmartThingsAgdAdapter';
import {CompositeAgdProvider} from '@modules/smart-agd/domain/CompositeAgdProvider';
import {basicAuth} from './shared/middleware/basicAuth';

// Smart Home Module
import {GetSmartHomeDevicesUseCase} from '@modules/smart-home/application/GetSmartHomeDevicesUseCase';
import {UpdateCameraLabelUseCase} from '@modules/smart-home/application/UpdateCameraLabelUseCase';
import {Go2RtcSmartHomeAdapter} from '@modules/smart-home/infrastructure/Go2RtcSmartHomeAdapter';
// import {ZigbeeMqttSmartHomeAdapter} from '@modules/smart-home/infrastructure/ZigbeeMqttSmartHomeAdapter';
import {CompositeSmartHomeProvider} from '@modules/smart-home/domain/CompositeSmartHomeProvider';
import {MqttConfigRepositoryPrisma} from './shared/connectors/mqtt/infrastructure/MqttConfigRepositoryPrisma';
// import {MqttJsClient} from './shared/connectors/mqtt/infrastructure/MqttJsClient';
import {SmartHomeController} from '@modules/smart-home/interface/SmartHomeController';
import {SmartHomeRoutes} from '@modules/smart-home/interface/SmartHomeRoutes';

const app = express();
const PORT = 3000;
const PAGES_DIR = path.join(__dirname, '..', 'src', 'pages');

app.use(express.json());
app.use(basicAuth);

// swagger
app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec)
);
// static
app.use(express.static(path.join(__dirname, '..', 'public')));

// pages
app.get('/', (_, res) => {
    res.sendFile(path.join(PAGES_DIR, 'home.html'));
});

app.get('/car-log', (_, res) => {
    res.sendFile(path.join(PAGES_DIR, 'car-log.html'));
});
app.get('/car-analytics', (_, res) => {
    res.sendFile(path.join(PAGES_DIR, 'car-analytics.html'));
});
app.get('/health', (_, res) => {
    res.sendFile(path.join(PAGES_DIR, 'health.html'));
});
app.get('/health/weights', (_, res) => {
    res.sendFile(path.join(PAGES_DIR, 'health-weights.html'));
});
app.get('/smart-agd', (_, res) => {
    res.sendFile(path.join(PAGES_DIR, 'smart-agd.html'));
});
app.get('/camera', (_, res) => {
    res.sendFile(path.join(PAGES_DIR, 'camera.html'));
});
app.get('/ai-chat', (_, res) => {
    res.sendFile(path.join(PAGES_DIR, 'ai-chat.html'));
});

// ===== COMPOSITION ROOT =====
const prisma = new PrismaClient();

const commentaryRepo = new CommentaryRepositoryPrisma(prisma);
const narratorRepo = new CommentatorRepositoryPrisma(prisma);
const presenter = new CommentaryPresenter();
const getCommentaryForFeatureUseCase =
    new GetCommentaryForFeatureUseCase(
        commentaryRepo,
        narratorRepo,
        presenter
    );

const createCommentaryUseCase = new CreateCommentaryUseCase(commentaryRepo);
const listCommentatorsUseCase = new ListCommentatorsUseCase(narratorRepo);
const commentaryController = new CommentaryController(
    getCommentaryForFeatureUseCase,
    createCommentaryUseCase,
    listCommentatorsUseCase
);

const featuresRepo = new FeaturesRepositoryPrisma(prisma);
const listFeaturesUseCase = new ListFeaturesUseCase(featuresRepo);
const featureController = new FeatureController(listFeaturesUseCase);
const carController = new CarController();
const fuelStatisticsUseCase = new GetFuelStatisticsUseCase(prisma);
const analyticsCache = new MemoryCarAnalyticsCache<CarAnalyticsResponse>();
const analyticsUseCase = new GetCarAnalyticsUseCase(
    new CarAnalyticsRepositoryPrisma(prisma), new GenerateFuelChartsUseCase(new LocalChartGenerator()), analyticsCache,
);
const analyticsController = new CarAnalyticsController(analyticsUseCase);
const fuelController = new FuelController(fuelStatisticsUseCase, analyticsCache, prisma);
const carRepository = new CarRepositoryPrisma(prisma);
const serviceRecordRepository = new ServiceRecordRepositoryPrisma(prisma);
const createServiceRecordUseCase = new CreateServiceRecordUseCase(carRepository, serviceRecordRepository);
const listServiceRecordsUseCase = new ListServiceRecordsUseCase(serviceRecordRepository);
const serviceController = new ServiceController(createServiceRecordUseCase, listServiceRecordsUseCase);
const reminderRepository = new ReminderRepositoryPrisma(prisma);
const reminderUseCases = new ReminderUseCases(reminderRepository, new Map([
    ['car', new CarReminderContextProvider(carRepository)]
]));
const reminderController = new ReminderController(reminderUseCases);
const healthController = new HealthController(new HealthUseCases(new HealthRepositoryPrisma(prisma)));

const familyTreeProvider = new NextcloudFamilyTreeProvider({
    webdavUrl: process.env.FAMILY_TREE_WEBDAV_URL || '',
    username: process.env.FAMILY_TREE_WEBDAV_USER || '',
    password: process.env.FAMILY_TREE_WEBDAV_PASSWORD || '',
    directory: process.env.FAMILY_TREE_DIRECTORY || '',
});
const familyTreeController = new FamilyTreeController(new GetFamilyTreeFileUseCase(familyTreeProvider));

const aiChatPersonas = new StaticPersonaCatalog();
const sendChatMessage = new SendChatMessageUseCase(
    aiChatPersonas,
    new OllamaChatProvider({
        baseUrl: process.env.OLLAMA_BASE_URL || '',
        model: process.env.OLLAMA_MODEL || '',
    }),
);
const aiChatController = new AiChatController(sendChatMessage);
const chatConversationController = new ChatConversationController(new ChatConversationUseCases(
    new ChatConversationRepositoryPrisma(prisma), aiChatPersonas, sendChatMessage,
));
const transcribeAudio = new TranscribeAudioUseCase(new HttpSpeechTranscriber({
    baseUrl: process.env.STT_BASE_URL || '',
    token: process.env.STT_API_TOKEN || '',
}));

// --- SmartThings Connector (Shared Kernel) ---
const stConfigRepo = new SmartThingsConfigRepositoryPrisma(prisma);
const stClient = new SmartThingsHttpClient(stConfigRepo, () => {
    console.log('ALARM: SmartThings token expired! Update it in SystemConfiguration table.');
});

// --- MQTT Connector (Shared Kernel) ---
const mqttConfigRepo = new MqttConfigRepositoryPrisma(prisma);
// const mqttClient = new MqttJsClient(mqttConfigRepo);

// AGD Module ---
const stAgdProvider = new SmartThingsAgdAdapter(stClient);
const compositeAgdProvider = new CompositeAgdProvider([stAgdProvider]);

const getAgdDevicesUseCase = new GetAgdDevicesUseCase(compositeAgdProvider);
const agdController = new AgdController(getAgdDevicesUseCase);

// --- Smart Home Module ---
const go2rtcSmartHomeProvider = new Go2RtcSmartHomeAdapter(prisma);
// const zigbeeMqttSmartHomeProvider = new ZigbeeMqttSmartHomeAdapter(mqttClient);

const compositeSmartHomeProvider = new CompositeSmartHomeProvider([
    go2rtcSmartHomeProvider,
    // zigbeeMqttSmartHomeProvider
]);

const getSmartHomeDevicesUseCase = new GetSmartHomeDevicesUseCase(compositeSmartHomeProvider);
const updateCameraLabelUseCase = new UpdateCameraLabelUseCase(compositeSmartHomeProvider);
const smartHomeController = new SmartHomeController(getSmartHomeDevicesUseCase, updateCameraLabelUseCase);
// ===== END COMPOSITION ROOT =====

// ===== ROUTES =====
app.use(FamilyTreeRoutes(familyTreeController));
// commentary
app.use('/api', CommentaryRoutes(commentaryController));
app.use('/api', featureRoutes(featureController));
app.use('/api', CarRoutes(carController, fuelController, serviceController, analyticsController));
app.use('/api', ReminderRoutes(reminderController));
app.use('/api', HealthRoutes(healthController));
app.use('/api', AgdRoutes(agdController));
app.use('/api', SmartHomeRoutes(smartHomeController));
app.use('/api', AiChatRoutes(aiChatController));
app.use('/api', ChatConversationRoutes(chatConversationController));
app.use('/api', SpeechRoutes(transcribeAudio));


// health check
app.get('/api/health', (_, res) => {
    res.json({status: 'ok'});
});

// start server
app.listen(PORT, '0.0.0.0', () => {
    console.log('Jamnik Henryk uruchomi system');
});
