import {Router} from 'express';
import {FamilyTreeController} from './FamilyTreeController';

export const FamilyTreeRoutes = (controller: FamilyTreeController) => {
    const router = Router({strict: true});

    // The trailing slash makes the HTML's ./rodzina.json resolve inside Family Tree.
    router.get('/family-tree', (_req, res) => {
        res.redirect(302, '/family-tree/');
    });
    router.get('/family-tree/', (req, res) => controller.getPage(req, res));
    router.get('/family-tree/rodzina.json', (req, res) => controller.getData(req, res));

    return router;
};
