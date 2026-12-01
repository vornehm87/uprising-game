import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.resolve(here, '../../src/levels/test_arena/assets/helion_cistern_dressing.glb');

if (typeof globalThis.FileReader === 'undefined') {
	globalThis.FileReader = class FileReader {
		readAsArrayBuffer(blob) {
			blob.arrayBuffer().then((buffer) => {
				this.result = buffer;
				this.onloadend?.();
			});
		}

		readAsDataURL(blob) {
			blob.arrayBuffer().then((buffer) => {
				this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buffer).toString('base64')}`;
				this.onloadend?.();
			});
		}
	};
}

const scene = new THREE.Scene();
scene.name = 'HelionCisternDressing';

const materials = {
	frame: new THREE.MeshStandardMaterial({
		name: 'Corporate Gunmetal',
		color: 0x20242a,
		metalness: 0.78,
		roughness: 0.4,
	}),
	ceramic: new THREE.MeshStandardMaterial({
		name: 'Aegis Ceramic',
		color: 0xdfe4ea,
		metalness: 0.18,
		roughness: 0.38,
	}),
	steel: new THREE.MeshStandardMaterial({
		name: 'Brushed Steel',
		color: 0x59616b,
		metalness: 0.82,
		roughness: 0.34,
	}),
};
materials.helion = new THREE.MeshStandardMaterial({
	name: 'Helion Chrism',
	color: 0xff8b1c,
	emissive: 0xff6a12,
	emissiveIntensity: 1.7,
	metalness: 0.2,
	roughness: 0.24,
	transparent: true,
	opacity: 0.78,
});
materials.cyan = new THREE.MeshStandardMaterial({
	name: 'Compliance Cyan',
	color: 0x00cfe8,
	emissive: 0x00bcd4,
	emissiveIntensity: 1.3,
	metalness: 0.2,
	roughness: 0.32,
});
materials.warning = new THREE.MeshStandardMaterial({
	name: 'Warning Red',
	color: 0xe02835,
	emissive: 0xa8101a,
	emissiveIntensity: 1.1,
	metalness: 0.25,
	roughness: 0.45,
});

function addMesh(parent, name, geometry, material, position, rotation = null) {
	const mesh = new THREE.Mesh(geometry, material);
	mesh.name = name;
	mesh.position.set(...position);
	if (rotation) mesh.rotation.set(...rotation);
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	parent.add(mesh);
	return mesh;
}

function addBox(parent, name, size, material, position, rotation = null) {
	return addMesh(parent, name, new THREE.BoxGeometry(...size), material, position, rotation);
}

function addCylinder(parent, name, radiusTop, radiusBottom, height, material, position, rotation = null, segments = 20) {
	return addMesh(
		parent,
		name,
		new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments, 1, false),
		material,
		position,
		rotation,
	);
}

function addPipeBetween(parent, name, start, end, radius, material, radialSegments = 10) {
	const a = new THREE.Vector3(...start);
	const b = new THREE.Vector3(...end);
	const direction = new THREE.Vector3().subVectors(b, a);
	const mesh = new THREE.Mesh(
		new THREE.CylinderGeometry(radius, radius, direction.length(), radialSegments, 1, false),
		material,
	);
	mesh.name = name;
	mesh.position.copy(a).add(b).multiplyScalar(0.5);
	mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	parent.add(mesh);
	return mesh;
}

function addTube(parent, name, points, radius, material) {
	const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
	return addMesh(parent, name, new THREE.TubeGeometry(curve, 32, radius, 10, false), material, [0, 0, 0]);
}

function createTank(name, x, z, scale = 1) {
	const group = new THREE.Group();
	group.name = name;
	group.position.set(x, 0, z);
	group.scale.setScalar(scale);
	scene.add(group);

	addBox(group, `${name}_Footing`, [1.45, 0.2, 1.45], materials.frame, [0, 0.1, 0]);
	addBox(group, `${name}_ToePlate`, [1.58, 0.08, 1.58], materials.steel, [0, 0.24, 0]);
	addCylinder(group, `${name}_LowerCollar`, 0.78, 0.78, 0.22, materials.steel, [0, 0.42, 0], null, 24);
	addCylinder(group, `${name}_OuterCanister`, 0.7, 0.7, 2.22, materials.frame, [0, 1.58, 0], null, 24);
	addCylinder(group, `${name}_HelionCore`, 0.43, 0.43, 1.72, materials.helion, [0, 1.65, 0], null, 24);
	addCylinder(group, `${name}_UpperCollar`, 0.78, 0.78, 0.2, materials.steel, [0, 2.76, 0], null, 24);
	addCylinder(group, `${name}_ShoulderCap`, 0.56, 0.73, 0.28, materials.ceramic, [0, 2.98, 0], null, 20);
	addCylinder(group, `${name}_Nozzle`, 0.2, 0.3, 0.36, materials.steel, [0, 3.28, 0], null, 16);

	for (let i = 0; i < 8; i++) {
		const angle = (Math.PI * 2 * i) / 8;
		const xPos = Math.cos(angle) * 0.61;
		const zPos = Math.sin(angle) * 0.61;
		addBox(
			group,
			`${name}_ArmorFin_${i + 1}`,
			[0.16, 2.08, 0.2],
			i % 2 === 0 ? materials.ceramic : materials.steel,
			[xPos, 1.58, zPos],
			[0, -angle, 0],
		);
		if (i % 2 === 0) {
			addBox(
				group,
				`${name}_AmberGauge_${i + 1}`,
				[0.055, 0.68, 0.035],
				materials.helion,
				[xPos * 1.05, 1.58, zPos * 1.05],
				[0, -angle, 0],
			);
		}
	}

	for (const y of [0.76, 1.58, 2.4]) {
		const ring = addMesh(
			group,
			`${name}_ContainmentRing_${y}`,
			new THREE.TorusGeometry(0.76, 0.065, 8, 24),
			materials.steel,
			[0, y, 0],
			[Math.PI / 2, 0, 0],
		);
		ring.castShadow = true;
	}

	for (const side of [-1, 1]) {
		addPipeBetween(
			group,
			`${name}_SideFeed_${side}`,
			[side * 0.5, 0.38, 0],
			[side * 0.5, 1.08, 0],
			0.105,
			materials.steel,
		);
		addPipeBetween(
			group,
			`${name}_SideReturn_${side}`,
			[side * 0.5, 2.3, 0],
			[side * 0.5, 2.82, 0],
			0.09,
			materials.frame,
		);
	}

	addBox(group, `${name}_StatusPanel`, [0.42, 0.27, 0.07], materials.ceramic, [0, 2.48, 0.735]);
	addBox(group, `${name}_StatusLight`, [0.18, 0.06, 0.025], materials.cyan, [0, 2.48, 0.78]);
	addBox(group, `${name}_PressureStripe`, [0.12, 0.42, 0.035], materials.warning, [0.34, 1.58, 0.73]);
	return group;
}

function createHeader(name, side) {
	const group = new THREE.Group();
	group.name = name;
	scene.add(group);
	const startX = side < 0 ? -15.5 : 15.5;
	const endX = side < 0 ? -4.8 : 4.8;
	const headerY = 2.72;
	const headerZ = -17.15;
	const bendX = side < 0 ? -10.2 : 10.2;
	const pts = [
		[startX, headerY, headerZ],
		[bendX, headerY, headerZ],
		[side * 7.2, headerY - 0.24, headerZ],
		[endX, headerY - 0.24, headerZ],
	];
	addTube(group, `${name}_SteamLine`, pts, 0.18, materials.frame);
	addTube(group, `${name}_HelionFeed`, pts.map(([x, y, z]) => [x, y, z + 0.035]), 0.055, materials.helion);
	for (const [x, y, z] of [pts[0], pts[1], pts[2], pts[3]]) {
		addBox(group, `${name}_WallClamp_${x}`, [0.3, 0.48, 0.32], materials.ceramic, [x, y, z]);
	}
	addBox(group, `${name}_ValveHousing`, [0.7, 0.52, 0.6], materials.ceramic, [side * 10.6, 2.3, headerZ]);
	addCylinder(group, `${name}_ValveWheel`, 0.22, 0.22, 0.07, materials.warning, [side * 10.6, 2.3, headerZ + 0.36], [Math.PI / 2, 0, 0], 16);
}

function createGateSigil() {
	const group = new THREE.Group();
	group.name = 'AegisGateSigil';
	group.position.set(0, 4.35, -17.25);
	scene.add(group);
	addBox(group, 'SigilBackplate', [5.8, 0.64, 0.24], materials.frame, [0, 0, 0]);
	addBox(group, 'SigilCeramicInset', [5.42, 0.42, 0.08], materials.ceramic, [0, 0, 0.16]);
	addBox(group, 'SigilCenterMark', [0.16, 0.48, 0.06], materials.cyan, [0, 0, 0.23]);
	addBox(group, 'SigilBarLeft', [1.5, 0.06, 0.045], materials.cyan, [-1.25, 0, 0.23]);
	addBox(group, 'SigilBarRight', [1.5, 0.06, 0.045], materials.cyan, [1.25, 0, 0.23]);
	addBox(group, 'SigilWarningLeft', [0.055, 0.48, 0.04], materials.warning, [-2.52, 0, 0.23]);
	addBox(group, 'SigilWarningRight', [0.055, 0.48, 0.04], materials.warning, [2.52, 0, 0.23]);
}

function createSideManifold(name, side) {
	const group = new THREE.Group();
	group.name = name;
	scene.add(group);

	const wallX = side * 17.42;
	const frontX = side * 17.23;
	const pipeSpan = 12.8;

	// Three service lines run along the side wall, leaving the central floor clear.
	addPipeBetween(group, `${name}_ReturnUpper`, [wallX, 3.0, -pipeSpan], [wallX, 3.0, pipeSpan], 0.135, materials.frame, 12);
	addPipeBetween(group, `${name}_HelionFeed`, [frontX, 3.0, -pipeSpan], [frontX, 3.0, pipeSpan], 0.055, materials.helion, 10);
	addPipeBetween(group, `${name}_ReturnLower`, [wallX, 2.38, -pipeSpan], [wallX, 2.38, pipeSpan], 0.105, materials.steel, 10);
	addPipeBetween(group, `${name}_CoolantLine`, [wallX, 2.68, -pipeSpan], [wallX, 2.68, pipeSpan], 0.085, materials.ceramic, 10);

	for (let index = 0; index < 6; index++) {
		const z = -11.2 + index * 4.48;
		addPipeBetween(
			group,
			`${name}_Riser_${index + 1}`,
			[wallX, 2.24, z],
			[wallX, 3.12, z],
			0.075,
			materials.steel,
			8,
		);
		addBox(group, `${name}_PipeSaddle_${index + 1}`, [0.52, 0.14, 0.34], materials.ceramic, [side * 17.13, 2.68, z]);
	}

	for (const [index, z] of [-7.2, 7.2].entries()) {
		addBox(group, `${name}_ServiceHousing_${index + 1}`, [0.16, 1.14, 1.74], materials.frame, [side * 17.42, 1.3, z]);
		addBox(group, `${name}_CeramicFace_${index + 1}`, [0.07, 0.82, 1.36], materials.ceramic, [side * 17.32, 1.3, z]);
		addBox(group, `${name}_StatusCyan_${index + 1}`, [0.045, 0.08, 0.7], materials.cyan, [side * 17.24, 1.63, z]);
		addBox(group, `${name}_StatusWarning_${index + 1}`, [0.045, 0.08, 0.22], materials.warning, [side * 17.24, 1.45, z - 0.4]);

		for (let slot = 0; slot < 4; slot++) {
			addBox(
				group,
				`${name}_Vent_${index + 1}_${slot + 1}`,
				[0.045, 0.035, 0.88],
				materials.steel,
				[side * 17.24, 0.96 + slot * 0.11, z],
			);
		}

		addCylinder(
			group,
			`${name}_ValveWheel_${index + 1}`,
			0.23,
			0.23,
			0.075,
			materials.warning,
			[side * 17.08, 1.3, z + 1.12],
			[0, 0, Math.PI / 2],
			16,
		);
	}
}

function createContainmentInlay() {
	const group = new THREE.Group();
	group.name = 'CentralContainmentInlay';
	scene.add(group);

	// A low-profile floor seal gives the combat center a focal point without adding collision.
	addMesh(
		group,
		'ContainmentOuterTrack',
		new THREE.TorusGeometry(6.95, 0.055, 8, 96),
		materials.steel,
		[0, 0.06, 0],
		[Math.PI / 2, 0, 0],
	);
	addMesh(
		group,
		'ContainmentInnerTrack',
		new THREE.TorusGeometry(6.52, 0.035, 8, 96),
		materials.frame,
		[0, 0.045, 0],
		[Math.PI / 2, 0, 0],
	);

	// Segmented Helion marks are spaced between the four raised service plates.
	for (let index = 0; index < 12; index++) {
		const angle = (Math.PI * 2 * (index + 0.5)) / 12;
		const radius = 6.74;
		addBox(
			group,
			`ContainmentAmberIndex_${index + 1}`,
			[0.58, 0.045, 0.1],
			materials.helion,
			[Math.cos(angle) * radius, 0.04, Math.sin(angle) * radius],
			[0, -angle - Math.PI / 2, 0],
		);
	}

	for (let index = 0; index < 4; index++) {
		const angle = (Math.PI * 2 * index) / 4;
		const radius = 6.88;
		const position = [Math.cos(angle) * radius, 0.055, Math.sin(angle) * radius];
		const rotation = [0, -angle, 0];
		addBox(group, `ContainmentLockPlate_${index + 1}`, [1.02, 0.07, 0.62], materials.ceramic, position, rotation);
		addBox(
			group,
			`ContainmentLockLight_${index + 1}`,
			[0.16, 0.035, 0.38],
			materials.cyan,
			[position[0], 0.108, position[2]],
			rotation,
		);
	}
}

createTank('HelionTank_NW', -15.5, -15.5, 0.94);
createTank('HelionTank_NE', 15.5, -15.5, 0.94);
createTank('HelionTank_N1', -4, -16.5, 0.82);
createTank('HelionTank_N2', 4, -16.5, 0.82);
createHeader('NorthHeader_West', -1);
createHeader('NorthHeader_East', 1);
createGateSigil();
createSideManifold('WestWall_Manifold', -1);
createSideManifold('EastWall_Manifold', 1);
createContainmentInlay();

function mergeStaticMeshesByMaterial(root) {
	root.updateMatrixWorld(true);
	const geometryByMaterial = new Map();
	root.traverse((object) => {
		if (!object.isMesh) return;
		const geometry = object.geometry.clone();
		geometry.applyMatrix4(object.matrixWorld);
		const material = object.material;
		if (!geometryByMaterial.has(material)) geometryByMaterial.set(material, []);
		geometryByMaterial.get(material).push(geometry);
	});

	const mergedScene = new THREE.Scene();
	mergedScene.name = root.name;
	for (const [material, geometries] of geometryByMaterial) {
		const geometry = mergeGeometries(geometries, false);
		for (const source of geometries) source.dispose();
		if (!geometry) throw new Error(`Could not merge static geometry for ${material.name}`);
		const mesh = new THREE.Mesh(geometry, material);
		mesh.name = `Static_${material.name.replaceAll(' ', '_')}`;
		mergedScene.add(mesh);
	}
	return mergedScene;
}

const exportScene = mergeStaticMeshesByMaterial(scene);
const exporter = new GLTFExporter();
const result = await exporter.parseAsync(exportScene, { binary: true, onlyVisible: true });
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, Buffer.from(result));
console.log(`Wrote ${outputPath} (${Buffer.byteLength(result)} bytes, ${exportScene.children.length} material-batched meshes)`);
